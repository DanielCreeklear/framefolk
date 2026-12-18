import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import type http from "node:http";
import path from "node:path";
import { PNG } from "pngjs";
import { frameAtTick } from "../../core/animation.js";
import { applyPaletteCycles } from "../../core/palette-cycles.js";
import { sceneOpacity } from "../../core/scene-transition.js";
import { createSpriteSheet, createSpriteSheetMetadata } from "../../core/sprite-sheet.js";
import { decodePng, readManifest } from "../../core/project.js";
import { readCompositedFrame } from "../../core/layers.js";
import type { PixelAsset, ProjectManifest, VideoScene } from "../../core/types.js";
import { fail, readJson, sendJson } from "../http.js";
import { defaultAsset, findFrame, loadProject, projectDirectory } from "../project-workspace.js";

async function readAssetFrames(directory: string, asset: ReturnType<typeof defaultAsset>): Promise<PNG[]> {
  return Promise.all(asset.frames.map(async (frame) => decodePng(await readCompositedFrame(directory, asset, frame))));
}

function download(response: http.ServerResponse, contentType: string, filename: string, content: Buffer): void {
  response.writeHead(200, {
    "content-type": contentType,
    "content-disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
  });
  response.end(content);
}

function parseColor(value: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) return [24, 32, 43];
  const color = match[1];
  return [0, 2, 4].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16)) as [number, number, number];
}

function blendPixel(target: PNG, offset: number, red: number, green: number, blue: number, alpha: number): void {
  const sourceAlpha = alpha / 255;
  const targetAlpha = target.data[offset + 3] / 255;
  const outputAlpha = sourceAlpha + targetAlpha * (1 - sourceAlpha);
  if (outputAlpha === 0) return;
  target.data[offset] = Math.round((red * sourceAlpha + target.data[offset] * targetAlpha * (1 - sourceAlpha)) / outputAlpha);
  target.data[offset + 1] = Math.round((green * sourceAlpha + target.data[offset + 1] * targetAlpha * (1 - sourceAlpha)) / outputAlpha);
  target.data[offset + 2] = Math.round((blue * sourceAlpha + target.data[offset + 2] * targetAlpha * (1 - sourceAlpha)) / outputAlpha);
  target.data[offset + 3] = Math.round(outputAlpha * 255);
}

async function renderSequenceFrame(
  directory: string,
  manifest: ProjectManifest,
  scene: VideoScene,
  localTick: number,
  outputScale: number,
  opacity: number,
  imageCache: Map<string, PNG>,
): Promise<PNG> {
  const frame = new PNG({ width: manifest.canvas.width * outputScale, height: manifest.canvas.height * outputScale });
  const background = parseColor(manifest.canvas.background);
  for (let offset = 0; offset < frame.data.length; offset += 4) {
    frame.data[offset] = Math.round(background[0] * opacity);
    frame.data[offset + 1] = Math.round(background[1] * opacity);
    frame.data[offset + 2] = Math.round(background[2] * opacity);
    frame.data[offset + 3] = 255;
  }

  for (const layer of scene.layers) {
    const asset = manifest.assets.find((item) => item.id === layer.assetId);
    if (!asset) throw fail("Uma cena aponta para uma arte que não existe.");
    const playback = layer.playback === "holdLast" ? "once" : layer.playback;
    const sourceFrame = frameAtTick(asset.frames, localTick, playback);
    const cyclePhase = (asset.paletteCycles ?? []).map((cycle) => Math.floor(localTick / cycle.stepTicks) % cycle.colors.length).join("-");
    const cacheKey = `${asset.id}:${sourceFrame.id}:${cyclePhase}`;
    let source = imageCache.get(cacheKey);
    if (!source) {
      source = PNG.sync.read(await readCompositedFrame(directory, asset, sourceFrame));
      applyPaletteCycles(source, asset.paletteCycles ?? [], localTick);
      imageCache.set(cacheKey, source);
      if (imageCache.size > 128) {
        const oldest = imageCache.keys().next().value;
        if (oldest) imageCache.delete(oldest);
      }
    }
    const factor = layer.scale * outputScale;
    const startX = layer.x * outputScale;
    const startY = layer.y * outputScale;
    for (let sourceY = 0; sourceY < source.height; sourceY += 1) {
      for (let sourceX = 0; sourceX < source.width; sourceX += 1) {
        const sourceOffset = (sourceY * source.width + sourceX) * 4;
        const alpha = source.data[sourceOffset + 3] * opacity;
        if (alpha <= 0) continue;
        for (let scaleY = 0; scaleY < factor; scaleY += 1) {
          const targetY = startY + sourceY * factor + scaleY;
          if (targetY < 0 || targetY >= frame.height) continue;
          for (let scaleX = 0; scaleX < factor; scaleX += 1) {
            const targetX = startX + sourceX * factor + scaleX;
            if (targetX < 0 || targetX >= frame.width) continue;
            const targetOffset = (targetY * frame.width + targetX) * 4;
            blendPixel(frame, targetOffset, source.data[sourceOffset], source.data[sourceOffset + 1], source.data[sourceOffset + 2], alpha);
          }
        }
      }
    }
  }
  return frame;
}

export async function handleExportRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "GET" && route === "/api/timeline/scene-preview.png") {
    const { directory, manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const scene = manifest.timeline?.scenes.find((item) => item.id === url.searchParams.get("sceneId"));
    if (!scene) throw fail("A cena não existe neste projeto.", 404);
    const previewScale = Math.max(1, Math.min(2, Math.floor(640 / Math.max(manifest.canvas.width, manifest.canvas.height))));
    const preview = await renderSequenceFrame(directory, manifest, scene, 0, previewScale, 1, new Map());
    response.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    response.end(PNG.sync.write(preview));
    return true;
  }

  if (method === "POST" && route === "/api/export/sequence") {
    const body = await readJson(request);
    const { directory, manifest } = await loadProject(String(body.projectId ?? ""));
    const timeline = manifest.timeline ?? { fps: 24 as const, outputScale: 4, scenes: [], soundtrack: null };
    let scenes = timeline.scenes;
    if (scenes.length === 0) {
      const asset = manifest.assets.find((item) => item.id === body.assetId) ?? manifest.assets.find((item) => item.kind === "animation");
      if (!asset) throw fail("Adicione uma animação ou cenas antes de exportar a sequência.");
      if (asset.referenceRole) throw fail("Uma imagem de referência não pode ser exportada como arte animada.");
      scenes = [{
        id: "animation-preview",
        durationTicks: asset.frames.reduce((total, frame) => total + frame.durationTicks, 0),
        layers: [{ id: "animation-preview-layer", name: asset.name, assetId: asset.id, x: 0, y: 0, scale: 1, playback: asset.playbackMode ?? "loop" }],
        transitionOut: { kind: "cut", durationTicks: 0 },
      }];
    }
    const totalTicks = scenes.reduce((total, scene) => total + scene.durationTicks, 0);
    if (totalTicks < 1 || totalTicks > 3600) throw fail("A sequência precisa durar até 30 segundos.");
    const outputScale = Math.max(1, Math.min(timeline.outputScale, 4, Math.floor(1280 / Math.max(manifest.canvas.width, manifest.canvas.height))));
    const ticksPerFrame = 120 / timeline.fps;
    const totalFrames = scenes.reduce((total, scene) => total + Math.ceil(scene.durationTicks / ticksPerFrame), 0);
    const safeName = manifest.name.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "framefolk";
    const sequencePath = path.join(directory, "exports", `${safeName}-sequence-${randomUUID().slice(0, 8)}`);
    await mkdir(sequencePath, { recursive: true });
    const imageCache = new Map<string, PNG>();
    const frameManifest: Array<{ index: number; file: string; sceneId: string; timestampTicks: number; durationTicks: number }> = [];
    let globalIndex = 0;
    let timelineTick = 0;

    for (let sceneIndex = 0; sceneIndex < scenes.length; sceneIndex += 1) {
      const scene = scenes[sceneIndex];
      const frameCount = Math.ceil(scene.durationTicks / ticksPerFrame);
      const previousFade = sceneIndex > 0 && scenes[sceneIndex - 1].transitionOut.kind === "fade"
        ? scenes[sceneIndex - 1].transitionOut.durationTicks : 0;
      const fadeOut = scene.transitionOut.kind === "fade" ? scene.transitionOut.durationTicks : 0;
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
        const localTick = frameIndex * ticksPerFrame;
        const opacity = sceneOpacity(localTick, scene.durationTicks, ticksPerFrame, previousFade, fadeOut);
        const image = await renderSequenceFrame(directory, manifest, scene, localTick, outputScale, opacity, imageCache);
        globalIndex += 1;
        const file = `frame-${String(globalIndex).padStart(5, "0")}.png`;
        await writeFile(path.join(sequencePath, file), PNG.sync.write(image));
        frameManifest.push({ index: globalIndex, file, sceneId: scene.id, timestampTicks: timelineTick + localTick, durationTicks: ticksPerFrame });
      }
      timelineTick += scene.durationTicks;
    }

    await writeFile(path.join(sequencePath, "sequence.json"), `${JSON.stringify({
      project: manifest.name,
      width: manifest.canvas.width * outputScale,
      height: manifest.canvas.height * outputScale,
      fps: timeline.fps,
      timebase: 120,
      frameCount: totalFrames,
      frames: frameManifest,
    }, null, 2)}\n`, "utf8");
    sendJson(response, { path: sequencePath, frameCount: totalFrames, width: manifest.canvas.width * outputScale, height: manifest.canvas.height * outputScale, fps: timeline.fps });
    return true;
  }

  if (method === "GET" && route === "/api/export/frame.png") {
    const { directory, manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId ? manifest.assets.find((item) => item.id === requestedAssetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const frame = findFrame(asset, url.searchParams.get("frameId") ?? asset.frames[0].id);
    const index = asset.frames.findIndex((item) => item.id === frame.id) + 1;
    download(response, "image/png", `${asset.name}-${index}.png`, await readCompositedFrame(directory, asset, frame));
    return true;
  }

  if (method === "GET" && route === "/api/export/sprite-sheet.png") {
    const { directory, manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId ? manifest.assets.find((item) => item.id === requestedAssetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const sheet = createSpriteSheet(asset, await readAssetFrames(directory, asset));
    download(response, "image/png", `${asset.name}-sheet.png`, PNG.sync.write(sheet));
    return true;
  }

  if (method === "GET" && route === "/api/export/sprite-sheet.json") {
    const { manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId ? manifest.assets.find((item) => item.id === requestedAssetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const metadata = createSpriteSheetMetadata(manifest, asset);
    const json = Buffer.from(JSON.stringify(metadata, null, 2), "utf8");
    download(response, "application/json; charset=utf-8", `${asset.name}-sheet.json`, json);
    return true;
  }

  if (method === "POST" && route === "/api/export/save") {
    const body = await readJson(request);
    const directory = projectDirectory(String(body.projectId ?? ""));
    const manifest = await readManifest(directory);
    const asset = manifest.assets.find((item) => item.id === body.assetId) ?? defaultAsset(manifest);
    const target = String(body.target ?? "");
    const name = asset.name.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "sprite";
    const exportDirectory = path.join(directory, "exports");
    await mkdir(exportDirectory, { recursive: true });

    let extension: string;
    let output: Buffer;
    if (target === "frame") {
      const frame = findFrame(asset, String(body.frameId ?? asset.frames[0].id));
      const index = asset.frames.findIndex((item) => item.id === frame.id) + 1;
      extension = "png";
      output = await readCompositedFrame(directory, asset, frame);
      const filename = `${name}-${index}-${randomUUID().slice(0, 8)}.${extension}`;
      const outputPath = path.join(exportDirectory, filename);
      await writeFile(outputPath, output);
      sendJson(response, { path: outputPath, filename, format: target, bytes: output.length });
      return true;
    }

    if (target === "spriteSheet") {
      const sheet = createSpriteSheet(asset, await readAssetFrames(directory, asset));
      extension = "png";
      output = PNG.sync.write(sheet);
    } else if (target === "metadata") {
      const metadata = createSpriteSheetMetadata(manifest, asset);
      extension = "json";
      output = Buffer.from(`${JSON.stringify(metadata, null, 2)}\n`, "utf8");
    } else {
      throw fail("Escolha frame, spriteSheet ou metadata para exportar.");
    }

    const filename = `${name}-sheet-${randomUUID().slice(0, 8)}.${extension}`;
    const outputPath = path.join(exportDirectory, filename);
    await writeFile(outputPath, output);
    sendJson(response, { path: outputPath, filename, format: target, bytes: output.length });
    return true;
  }

  return false;
}
