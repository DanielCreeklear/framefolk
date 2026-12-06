import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import type { PixelAsset, ProjectManifest, ProjectSummary } from "./types.js";

export const MAX_CANVAS_EDGE = 512;

export function createBlankPng(width: number, height: number): Buffer {
  return PNG.sync.write({
    width,
    height,
    data: Buffer.alloc(width * height * 4),
  });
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
    name: "Sprite",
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
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporaryPath, filePath);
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
    if (!Array.isArray(asset.frames) || asset.frames.length === 0) {
      throw new Error(`O asset “${asset.name}” não contém frames.`);
    }
    for (const frame of asset.frames) {
      if (path.isAbsolute(frame.file) || frame.file.split(/[\\/]/).includes("..")) {
        throw new Error("O projeto contém um caminho de asset inválido.");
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
