import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import type { PixelAsset, ProjectManifest, ProjectSummary } from "./types.js";

export const MAX_CANVAS_EDGE = 512;

export function createBlankPng(width: number, height: number): Buffer {
  const image = new PNG({ width, height });
  image.data.fill(0);
  return PNG.sync.write(image);
}

export function decodePng(buffer: Buffer): PNG {
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error("O arquivo selecionado não é um PNG válido.");
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  validateDimensions(width, height);
  return PNG.sync.read(buffer);
}

export function validateDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error("As dimensões precisam ser números inteiros positivos.");
  }
  if (width > MAX_CANVAS_EDGE || height > MAX_CANVAS_EDGE) {
    throw new Error(`O limite inicial é ${MAX_CANVAS_EDGE} × ${MAX_CANVAS_EDGE} pixels.`);
  }
}

export function createManifest(name: string, width: number, height: number): {
  manifest: ProjectManifest;
  framePath: string;
} {
  validateDimensions(width, height);
  const projectId = randomUUID();
  const assetId = randomUUID();
  const frameId = randomUUID();
  const framePath = `assets/sprites/${assetId}/${frameId}.png`;
  const asset: PixelAsset = {
    id: assetId,
    kind: "animation",
    name: "Artwork",
    width,
    height,
    frames: [{ id: frameId, file: framePath, durationTicks: 10 }],
  };

  return {
    framePath,
    manifest: {
      format: "framefolk",
      schemaVersion: 1,
      id: projectId,
      name: name.trim() || "Untitled project",
      revision: 0,
      canvas: { width, height, background: "#18202b" },
      palette: { mode: "free", colors: [] },
      timebase: 120,
      assets: [asset],
      timeline: { fps: 24, outputScale: 4, scenes: [], soundtrack: null },
    },
  };
}

export async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export async function writeFileAtomic(filePath: string, content: Buffer | string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, content);
  try {
    await rename(temporaryPath, filePath);
  } catch (error) {
    const issue = error as NodeJS.ErrnoException;
    if (process.platform !== "win32" || !["EEXIST", "EPERM", "ENOTEMPTY"].includes(issue.code ?? "")) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }

    const backupPath = `${filePath}.${randomUUID()}.bak`;
    try {
      await rename(filePath, backupPath);
    } catch (backupError) {
      await unlink(temporaryPath).catch(() => undefined);
      throw backupError;
    }
    try {
      await rename(temporaryPath, filePath);
    } catch (replaceError) {
      await rename(backupPath, filePath);
      await unlink(temporaryPath).catch(() => undefined);
      throw replaceError;
    }
    await unlink(backupPath).catch(() => undefined);
  }
}

export async function createProjectFiles(
  projectDirectory: string,
  manifest: ProjectManifest,
  framePath: string,
  framePng: Buffer,
): Promise<void> {
  await mkdir(path.join(projectDirectory, path.dirname(framePath)), { recursive: true });
  await writeFile(path.join(projectDirectory, framePath), framePng);
  await writeJsonAtomic(path.join(projectDirectory, "framefolk.json"), manifest);
}

export async function readManifest(projectDirectory: string): Promise<ProjectManifest> {
  const manifestPath = path.join(projectDirectory, "framefolk.json");
  const raw = JSON.parse(await readFile(manifestPath, "utf8")) as ProjectManifest;
  if (raw.format !== "framefolk" || raw.schemaVersion !== 1 || !Array.isArray(raw.assets)) {
    throw new Error("Este projeto não usa uma versão de formato compatível.");
  }
  if (!Number.isInteger(raw.revision) || raw.revision < 0) {
    throw new Error("O projeto tem uma revisão inválida.");
  }
  validateDimensions(raw.canvas.width, raw.canvas.height);
  for (const asset of raw.assets) {
    validateDimensions(asset.width, asset.height);
    if (asset.referenceRole !== undefined
      && !["character", "background", "style", "pose", "prop"].includes(asset.referenceRole)) {
      throw new Error(`O asset “${asset.name}” tem um papel de referência inválido.`);
    }
    if (!Array.isArray(asset.frames) || asset.frames.length === 0) {
      throw new Error(`O asset “${asset.name}” não contém frames.`);
    }
    if (asset.playbackMode && !["loop", "once", "pingPong", "pingPongReverse"].includes(asset.playbackMode)) {
      throw new Error(`O asset “${asset.name}” tem um modo de reprodução inválido.`);
    }
    const layerIds = new Set<string>();
    for (const layer of asset.layers ?? []) {
      if (!layer.id || !layer.name || layerIds.has(layer.id) || typeof layer.visible !== "boolean"
        || !Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1) {
        throw new Error(`O asset “${asset.name}” contém uma camada inválida.`);
      }
      layerIds.add(layer.id);
    }
    for (const frame of asset.frames) {
      if (path.isAbsolute(frame.file) || frame.file.split(/[\\/]/).includes("..")) {
        throw new Error("O projeto contém um caminho de asset inválido.");
      }
      for (const celPath of Object.values(frame.cels ?? {})) {
        if (path.isAbsolute(celPath) || celPath.split(/[\\/]/).includes("..")) throw new Error("O projeto contém um caminho de cel inválido.");
      }
      if (asset.layers?.length && asset.layers.some((layer) => !frame.cels?.[layer.id])) {
        throw new Error(`O frame em “${asset.name}” não tem cels para todas as camadas.`);
      }
      if (frame.keyPose !== undefined && typeof frame.keyPose !== "boolean") throw new Error("O projeto contém um marcador de pose-chave inválido.");
    }
    const frameIds = new Set(asset.frames.map((frame) => frame.id));
    for (const tag of asset.tags ?? []) {
      if (!frameIds.has(tag.fromFrameId) || !frameIds.has(tag.toFrameId)
        || !["loop", "once", "pingPong", "pingPongReverse"].includes(tag.playbackMode)
        || !Number.isInteger(tag.repeatCount) || tag.repeatCount < 0 || tag.repeatCount > 100
        || asset.frames.findIndex((frame) => frame.id === tag.fromFrameId) > asset.frames.findIndex((frame) => frame.id === tag.toFrameId)) {
        throw new Error(`O asset “${asset.name}” contém um trecho de animação inválido.`);
      }
    }
    const cycledColors = new Set<string>();
    for (const cycle of asset.paletteCycles ?? []) {
      if (!cycle.id || !cycle.name || cycle.colors.length < 2 || cycle.colors.length > 16
        || new Set(cycle.colors.map((color) => color.toLowerCase())).size !== cycle.colors.length
        || !["forward", "reverse"].includes(cycle.direction) || !Number.isInteger(cycle.stepTicks) || cycle.stepTicks < 1 || cycle.stepTicks > 1200
        || cycle.colors.some((color) => !/^#[0-9a-f]{6}$/i.test(color) || cycledColors.has(color.toLowerCase()))) {
        throw new Error(`O asset “${asset.name}” contém um ciclo de paleta inválido.`);
      }
      cycle.colors.forEach((color) => cycledColors.add(color.toLowerCase()));
    }
  }
  if (raw.timeline) {
    const { fps, scenes } = raw.timeline;
    if (![12, 15, 24, 30].includes(fps) || !Number.isInteger(raw.timeline.outputScale)
      || raw.timeline.outputScale < 1 || raw.timeline.outputScale > 4 || !Array.isArray(scenes)
      || scenes.length > 20) throw new Error("A timeline contém configurações inválidas.");
    const knownAssets = new Set(raw.assets.map((asset) => asset.id));
    for (const scene of scenes) {
      if (Array.isArray(scene.layers)) scene.layers.forEach((layer, index) => {
        if (layer && typeof layer === "object") {
          layer.id ??= `${scene.id}:layer:${index}`;
          layer.name ??= raw.assets.find((asset) => asset.id === layer.assetId)?.name ?? `Camada ${index + 1}`;
        }
      });
      if (!scene.id || !Number.isInteger(scene.durationTicks) || scene.durationTicks < 5
        || scene.durationTicks > 3600 || scene.durationTicks % (120 / fps) !== 0
        || !Array.isArray(scene.layers) || scene.layers.length < 1 || scene.layers.length > 8
        || !["cut", "fade"].includes(scene.transitionOut.kind)
        || !Number.isInteger(scene.transitionOut.durationTicks) || scene.transitionOut.durationTicks < 0
        || scene.transitionOut.durationTicks > scene.durationTicks / 2
        || (scene.transitionOut.kind === "cut" && scene.transitionOut.durationTicks !== 0)) {
        throw new Error(`A cena “${scene.id}” contém configurações inválidas.`);
      }
      const sceneLayerIds = new Set<string>();
      for (const layer of scene.layers) {
        const layerAsset = raw.assets.find((asset) => asset.id === layer.assetId);
        if (!layer.id || sceneLayerIds.has(layer.id) || !knownAssets.has(layer.assetId) || !Number.isFinite(layer.x) || !Number.isFinite(layer.y)
          || Math.abs(layer.x) > 4096 || Math.abs(layer.y) > 4096
          || !Number.isInteger(layer.scale) || layer.scale < 1 || layer.scale > 8
          || !["loop", "once", "holdLast", "pingPong", "pingPongReverse"].includes(layer.playback)) {
          throw new Error(`A cena “${scene.id}” contém uma camada inválida.`);
        }
        if (layerAsset?.referenceRole) throw new Error(`A referência “${layerAsset.name}” não pode ser usada como arte de cena.`);
        sceneLayerIds.add(layer.id);
      }
    }
  }
  return raw;
}

export function summarizeProject(manifest: ProjectManifest): ProjectSummary {
  return {
    id: manifest.id,
    name: manifest.name,
    revision: manifest.revision,
    canvas: manifest.canvas,
    palette: manifest.palette,
    timeline: manifest.timeline,
    timebase: manifest.timebase,
    assets: manifest.assets,
  };
}

export async function readFrame(projectDirectory: string, relativePath: string): Promise<Buffer> {
  if (path.isAbsolute(relativePath) || relativePath.split(/[\\/]/).includes("..")) {
    throw new Error("O caminho do frame não é permitido.");
  }
  return readFile(path.join(projectDirectory, relativePath));
}
