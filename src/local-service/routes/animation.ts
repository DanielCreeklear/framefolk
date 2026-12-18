import { randomUUID } from "node:crypto";
import type http from "node:http";
import { PNG } from "pngjs";
import { reviewAnimation } from "../../core/animation-review.js";
import { readCompositedFrame } from "../../core/layers.js";
import { readFrame } from "../../core/project.js";
import type { AnimationTag, PlaybackMode } from "../../core/types.js";
import { fail, readJson, sendJson } from "../http.js";
import { findFrame, loadProject, MAX_ANIMATION_FRAMES, mutateFrame, mutateProject, undoProject } from "../project-workspace.js";

export async function handleAnimationRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "POST" && route === "/api/animation/review") {
    const body = await readJson(request);
    const { directory, manifest } = await loadProject(String(body.projectId ?? ""));
    const asset = manifest.assets.find((item) => item.id === body.assetId);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    if (asset.kind !== "animation") throw fail("A revisão de movimento requer um asset de animação.");
    const images = await Promise.all(asset.frames.map(async (frame) => PNG.sync.read(await readCompositedFrame(directory, asset, frame))));
    sendJson(response, { review: reviewAnimation(images, (asset.playbackMode ?? "loop") === "loop") });
    return true;
  }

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
        const frameDuration = asset.kind === "sprite" ? 10 : frame.durationTicks;
        if (asset.kind === "sprite") frame.durationTicks = frameDuration;
        const newFrameId = randomUUID();
        const relativePath = `assets/sprites/${asset.id}/${newFrameId}.png`;
        const newFrame = { id: newFrameId, file: relativePath, durationTicks: frameDuration, cels: {} as Record<string, string> };
        const changes = [{ path: relativePath, content: source }];
        for (const layer of asset.layers ?? []) {
          const sourceCelPath = frame.cels?.[layer.id];
          if (!sourceCelPath) continue;
          const celPath = `assets/sprites/${asset.id}/layers/${layer.id}/${newFrameId}.png`;
          newFrame.cels[layer.id] = celPath;
          changes.push({ path: celPath, content: await readFrame(directory, sourceCelPath) });
        }
        if (Object.keys(newFrame.cels).length === 0) delete (newFrame as { cels?: Record<string, string> }).cels;
        const index = asset.frames.findIndex((item) => item.id === frame.id);
        asset.frames.splice(index + 1, 0, newFrame);
        asset.kind = "animation";
        return { changes, result: { selectedFrameId: newFrameId } };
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
        asset.tags = asset.tags?.filter((tag) => tag.fromFrameId !== frame.id && tag.toFrameId !== frame.id);
        const changes = [{ path: frame.file, content: null }];
        for (const celPath of Object.values(frame.cels ?? {})) changes.push({ path: celPath, content: null });
        return { changes, result: { selectedFrameId: asset.frames[0].id } };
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
        for (const tag of asset.tags ?? []) {
          const fromIndex = asset.frames.findIndex((item) => item.id === tag.fromFrameId);
          const toIndex = asset.frames.findIndex((item) => item.id === tag.toFrameId);
          if (fromIndex > toIndex) throw fail(`Mover o frame quebraria o trecho “${tag.name}”.`);
        }
        return { changes: [] };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/key-pose") {
    const body = await readJson(request);
    if (typeof body.keyPose !== "boolean") throw fail("Informe se o frame é uma pose-chave.");
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, _directory, _asset, frame) => {
        frame.keyPose = body.keyPose as boolean;
        return { changes: [] };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/animation/settings") {
    const body = await readJson(request);
    const playbackMode = String(body.playbackMode) as PlaybackMode;
    if (!["loop", "once", "pingPong", "pingPongReverse"].includes(playbackMode)) throw fail("Modo de reprodução inválido.");
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, _directory, asset) => {
        asset.playbackMode = playbackMode;
        return { changes: [] };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/animation/tag/add") {
    const body = await readJson(request);
    const name = String(body.name ?? "").trim();
    const playbackMode = String(body.playbackMode) as PlaybackMode;
    const repeatCount = Number(body.repeatCount ?? 0);
    if (name.length < 1 || name.length > 40) throw fail("O nome da tag precisa ter de 1 a 40 caracteres.");
    if (!["loop", "once", "pingPong", "pingPongReverse"].includes(playbackMode)) throw fail("Modo de reprodução inválido.");
    if (!Number.isInteger(repeatCount) || repeatCount < 0 || repeatCount > 100) throw fail("Repetições precisa ser entre 0 e 100; zero segue o modo de reprodução escolhido.");
    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.fromFrameId ?? ""),
      Number(body.baseRevision),
      async (_manifest, _directory, asset, fromFrame) => {
        const toFrameId = String(body.toFrameId ?? "");
        if (!asset.frames.some((item) => item.id === toFrameId)) throw fail("O frame final não existe neste asset.");
        if (asset.frames.findIndex((item) => item.id === fromFrame.id) > asset.frames.findIndex((item) => item.id === toFrameId)) {
          throw fail("O frame inicial precisa vir antes do frame final.");
        }
        const tag: AnimationTag = { id: randomUUID(), name, fromFrameId: fromFrame.id, toFrameId, playbackMode, repeatCount };
        asset.tags = [...(asset.tags ?? []), tag];
        return { changes: [], result: { tagId: tag.id } };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/animation/tag/delete") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const asset = manifest.assets.find((item) => item.id === body.assetId);
      if (!asset) throw fail("O asset não existe neste projeto.", 404);
      const tags = asset.tags ?? [];
      const nextTags = tags.filter((tag) => tag.id !== body.tagId);
      if (nextTags.length === tags.length) throw fail("A tag não foi encontrada.", 404);
      asset.tags = nextTags;
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  return false;
}
