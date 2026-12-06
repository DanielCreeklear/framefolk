import { randomUUID } from "node:crypto";
import type http from "node:http";
import { newTransparentCel, prepareLayers, readCompositedFrame } from "../../core/layers.js";
import type { PixelLayer } from "../../core/types.js";
import { fail, readJson, sendJson } from "../http.js";
import { mutateProject } from "../project-workspace.js";

export async function handleLayerRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  if (request.method !== "POST") return false;
  const route = url.pathname;

  if (route === "/api/layer/add") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest, directory) => {
      const asset = manifest.assets.find((item) => item.id === body.assetId);
      if (!asset) throw fail("O asset não existe neste projeto.", 404);
      if ((asset.layers?.length ?? 0) >= 16) throw fail("Um asset pode ter até 16 camadas.");
      const changes = await prepareLayers(directory, asset);
      const layer: PixelLayer = {
        id: randomUUID(),
        name: String(body.name ?? "New layer").trim().slice(0, 80) || "New layer",
        visible: true,
        opacity: 1,
      };
      asset.layers!.push(layer);
      for (const frame of asset.frames) {
        const celPath = `assets/sprites/${asset.id}/layers/${layer.id}/${frame.id}.png`;
        frame.cels = { ...frame.cels, [layer.id]: celPath };
        changes.push({ path: celPath, content: newTransparentCel(asset.width, asset.height) });
      }
      return { changes, result: { layerId: layer.id } };
    });
    sendJson(response, result);
    return true;
  }

  if (route === "/api/layer/update") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest, directory) => {
      const asset = manifest.assets.find((item) => item.id === body.assetId);
      if (!asset) throw fail("O asset não existe neste projeto.", 404);
      const changes = await prepareLayers(directory, asset);
      const layer = asset.layers!.find((item) => item.id === body.layerId);
      if (!layer) throw fail("A camada não foi encontrada.", 404);
      if (typeof body.name === "string") layer.name = body.name.trim().slice(0, 80) || layer.name;
      if (typeof body.visible === "boolean") layer.visible = body.visible;
      if (body.opacity !== undefined) {
        const opacity = Number(body.opacity);
        if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) throw fail("A opacidade precisa ficar entre 0 e 1.");
        layer.opacity = opacity;
      }
      for (const frame of asset.frames) {
        changes.push({ path: frame.file, content: await readCompositedFrame(directory, asset, frame) });
      }
      return { changes };
    });
    sendJson(response, result);
    return true;
  }

  if (route === "/api/layer/delete") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest, directory) => {
      const asset = manifest.assets.find((item) => item.id === body.assetId);
      if (!asset) throw fail("O asset não existe neste projeto.", 404);
      const changes = await prepareLayers(directory, asset);
      if (asset.layers!.length <= 1) throw fail("Um asset precisa manter pelo menos uma camada.");
      const index = asset.layers!.findIndex((item) => item.id === body.layerId);
      if (index < 0) throw fail("A camada não foi encontrada.", 404);
      const [removed] = asset.layers!.splice(index, 1);
      for (const frame of asset.frames) {
        const celPath = frame.cels?.[removed.id];
        if (celPath) changes.push({ path: celPath, content: null });
        if (frame.cels) delete frame.cels[removed.id];
        changes.push({ path: frame.file, content: await readCompositedFrame(directory, asset, frame) });
      }
      return { changes, result: { selectedLayerId: asset.layers![Math.max(0, index - 1)].id } };
    });
    sendJson(response, result);
    return true;
  }

  if (route === "/api/layer/move") {
    const body = await readJson(request);
    const direction = Number(body.direction);
    if (direction !== -1 && direction !== 1) throw fail("Direção inválida.");
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest, directory) => {
      const asset = manifest.assets.find((item) => item.id === body.assetId);
      if (!asset) throw fail("O asset não existe neste projeto.", 404);
      const changes = await prepareLayers(directory, asset);
      const layers = asset.layers!;
      const index = layers.findIndex((item) => item.id === body.layerId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= layers.length) throw fail("A camada não pode ser movida nessa direção.");
      [layers[index], layers[nextIndex]] = [layers[nextIndex], layers[index]];
      for (const frame of asset.frames) {
        changes.push({ path: frame.file, content: await readCompositedFrame(directory, asset, frame) });
      }
      return { changes };
    });
    sendJson(response, result);
    return true;
  }

  return false;
}
