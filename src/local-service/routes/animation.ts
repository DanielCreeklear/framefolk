import { randomUUID } from "node:crypto";
import type http from "node:http";
import { readFrame } from "../../core/project.js";
import { fail, readJson, sendJson } from "../http.js";
import { findFrame, loadProject, MAX_ANIMATION_FRAMES, mutateFrame, undoProject } from "../project-workspace.js";

export async function handleAnimationRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "POST" && route === "/api/undo") {
    const body = await readJson(request);
    const project = await undoProject(String(body.projectId ?? ""), Number(body.baseRevision));
    sendJson(response, { project });
    return true;
  }

  if (method === "POST" && route === "/api/frame/add") {
    const body = await readJson(request);
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, directory, asset, frame) => {
        if (asset.frames.length >= MAX_ANIMATION_FRAMES) {
          throw fail(`O limite é ${MAX_ANIMATION_FRAMES} frames por animação.`);
        }
        const source = await readFrame(directory, frame.file);
        const newFrameId = randomUUID();
        const relativePath = `assets/sprites/${asset.id}/${newFrameId}.png`;
        const newFrame = { id: newFrameId, file: relativePath, durationTicks: frame.durationTicks };
        const index = asset.frames.findIndex((item) => item.id === frame.id);
        asset.frames.splice(index + 1, 0, newFrame);
        asset.kind = "animation";
        return { changes: [{ path: relativePath, content: source }], result: { selectedFrameId: newFrameId } };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/delete") {
    const body = await readJson(request);
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, _directory, asset, frame) => {
        if (asset.frames.length <= 1) throw fail("Uma animação precisa manter pelo menos um frame.");
        asset.frames = asset.frames.filter((item) => item.id !== frame.id);
        return { changes: [{ path: frame.file, content: null }], result: { selectedFrameId: asset.frames[0].id } };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/duration") {
    const body = await readJson(request);
    const durationTicks = Number(body.durationTicks);
    if (!Number.isInteger(durationTicks) || durationTicks < 1 || durationTicks > 1200) {
      throw fail("A duração precisa ficar entre 1 e 1200 ticks.");
    }
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, _directory, _asset, frame) => {
        frame.durationTicks = durationTicks;
        return { changes: [] };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/move") {
    const body = await readJson(request);
    const direction = Number(body.direction);
    if (direction !== -1 && direction !== 1) throw fail("Direção de movimento inválida.");
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, _directory, asset, frame) => {
        const index = asset.frames.findIndex((item) => item.id === frame.id);
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= asset.frames.length) throw fail("O frame não pode ser movido nessa direção.");
        [asset.frames[index], asset.frames[nextIndex]] = [asset.frames[nextIndex], asset.frames[index]];
        return { changes: [] };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  return false;
}
