import type http from "node:http";
import { PNG } from "pngjs";
import { frameCelPath, renderCompositedFrame } from "../../core/layers.js";
import { decodePng, readFrame } from "../../core/project.js";
import { expandDrawingOperations } from "../../core/drawing.js";
import type { DrawOperation } from "../../core/drawing.js";
import type { DrawPixel } from "../../core/types.js";
import type { AnimationFrame, PixelAsset, ProjectManifest } from "../../core/types.js";
import { applyPixels } from "../pixel-edits.js";
import { fail, readJson, sendJson } from "../http.js";
import { mutateFrame } from "../project-workspace.js";

const MAX_DRAW_PIXELS = 65_536;

async function drawOnFrame(
  manifest: ProjectManifest,
  directory: string,
  asset: PixelAsset,
  frame: AnimationFrame,
  pixels: DrawPixel[],
  requestedLayerId?: string,
) {
  const layer = requestedLayerId
    ? asset.layers?.find((item) => item.id === requestedLayerId)
    : asset.layers?.[0];
  if (requestedLayerId && !layer) throw fail("A camada selecionada não existe neste asset.", 404);
  const celPath = layer ? frameCelPath(frame, layer) : undefined;
  if (layer && !celPath) throw fail("O frame não tem um cel para esta camada.");
  const image = decodePng(await readFrame(directory, celPath ?? frame.file));
  const result = applyPixels(manifest, image, pixels);
  if (result.changedPixels === 0) return { changes: [], result };

  const editedPng = PNG.sync.write(image);
  if (!layer || !celPath) return { changes: [{ path: frame.file, content: editedPng }], result };
  const layers = new Map<string, PNG>([[layer.id, image]]);
  const composite = await renderCompositedFrame(directory, asset, frame, layers);
  return {
    changes: [
      { path: celPath, content: editedPng },
      { path: frame.file, content: PNG.sync.write(composite) },
    ],
    result,
  };
}

export async function handleDrawingRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "POST" && route === "/api/draw") {
    const body = await readJson(request);
    if (!Array.isArray(body.pixels) || body.pixels.length > MAX_DRAW_PIXELS) {
      throw fail(`Um lote pode alterar até ${MAX_DRAW_PIXELS} pixels.`);
    }
    const pixels = body.pixels.map((value) => {
      const pixel = value as Partial<DrawPixel>;
      if (!Number.isInteger(pixel.x) || !Number.isInteger(pixel.y) || typeof pixel.color !== "string") {
        throw fail("Um pixel do lote está inválido.");
      }
      return { x: Number(pixel.x), y: Number(pixel.y), color: pixel.color };
    });

    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (manifest, directory, asset, frame) => drawOnFrame(manifest, directory, asset, frame, pixels, typeof body.layerId === "string" ? body.layerId : undefined),
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/agent/draw") {
    const body = await readJson(request);
    if (!Array.isArray(body.operations) || body.operations.length > 256) {
      throw fail("Um lote pode conter até 256 operações.");
    }

    const result = await mutateFrame(
      String(body.projectId ?? ""),
      String(body.frameId ?? ""),
      Number(body.baseRevision),
      async (manifest, directory, asset, frame) => {
        const layer = typeof body.layerId === "string"
          ? asset.layers?.find((item) => item.id === body.layerId)
          : asset.layers?.[0];
        if (body.layerId && !layer) throw fail("A camada selecionada não existe neste asset.", 404);
        const celPath = layer ? frameCelPath(frame, layer) : undefined;
        if (layer && !celPath) throw fail("O frame não tem um cel para esta camada.");
        const image = decodePng(await readFrame(directory, celPath ?? frame.file));
        let pixels: DrawPixel[];
        try {
          pixels = expandDrawingOperations(body.operations as DrawOperation[], asset.width, asset.height, image.data);
        } catch (issue) {
          throw fail(issue instanceof Error ? issue.message : "Operação de desenho inválida.");
        }
        const change = applyPixels(manifest, image, pixels);
        if (change.changedPixels === 0) return { changes: [], result: change };
        if (!layer || !celPath) return { changes: [{ path: frame.file, content: PNG.sync.write(image) }], result: change };
        const composite = await renderCompositedFrame(directory, asset, frame, new Map([[layer.id, image]]));
        return {
          changes: [
            { path: celPath, content: PNG.sync.write(image) },
            { path: frame.file, content: PNG.sync.write(composite) },
          ],
          result: change,
        };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  return false;
}
