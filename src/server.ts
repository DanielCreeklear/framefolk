import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { applyTransaction, undoTransaction } from "./core/transactions.js";
import { expandDrawingOperations } from "./core/drawing.js";
import {
  createBlankPng,
  createManifest,
  createProjectFiles,
  decodePng,
  readFrame,
  readManifest,
  summarizeProject,
  validateDimensions,
  writeJsonAtomic,
} from "./core/project.js";
import type { AnimationFrame, DrawPixel, PixelAsset, ProjectManifest, VideoScene } from "./core/types.js";
import type { DrawOperation } from "./core/drawing.js";

const PORT = Number(process.env.FRAMEFOLK_PORT ?? 3147);
const WORKSPACE_ROOT = path.resolve(process.env.FRAMEFOLK_WORKSPACE ?? ".framefolk");
const PROJECTS_ROOT = path.join(WORKSPACE_ROOT, "projects");
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const MAX_DRAW_PIXELS = 65_536;
const MAX_ANIMATION_FRAMES = 120;
const MAX_TIMELINE_TICKS = 3_600;
const MIME_BY_EXTENSION: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

let activeProjectId: string | null = null;
let mutationQueue: Promise<void> = Promise.resolve();

interface ApiError extends Error {
  status?: number;
  code?: string;
}

function fail(message: string, status = 400, code?: string): ApiError {
  return Object.assign(new Error(message), { status, code });
}

function serializeMutation<T>(action: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(action);
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function json(response: http.ServerResponse, value: unknown, status = 200): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

async function bodyJson(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_REQUEST_BYTES) throw fail("O arquivo excede o limite de envio de 8 MB.", 413);
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw fail("A solicitação não contém JSON válido.");
  }
}

function projectDirectory(projectId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw fail("Projeto inválido.");
  return path.join(PROJECTS_ROOT, `${projectId}.framefolk`);
}

async function loadProject(projectId = activeProjectId): Promise<{
  directory: string;
  manifest: ProjectManifest;
}> {
  if (!projectId) throw fail("Nenhum projeto está aberto.", 404, "NO_PROJECT");
  const directory = projectDirectory(projectId);
  const manifest = await readManifest(directory);
  return { directory, manifest };
}

function defaultAsset(manifest: ProjectManifest): PixelAsset {
  const asset = manifest.assets.find((item) => item.kind === "animation");
  if (!asset) throw fail("O projeto não tem uma animação aberta.", 404);
  return asset;
}

function findFrame(asset: PixelAsset, frameId: string): AnimationFrame {
  const frame = asset.frames.find((item) => item.id === frameId);
  if (!frame) throw fail("O frame não existe neste projeto.", 404);
  return frame;
}

function decodeColor(value: string): [number, number, number, number] {
  if (value === "transparent") return [0, 0, 0, 0];
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw fail("Use uma cor hexadecimal no formato #RRGGBB.");
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
    255,
  ];
}

function applyPixels(manifest: ProjectManifest, image: PNG, pixels: DrawPixel[]): {
  changedPixels: number;
  changedBounds: { x: number; y: number; width: number; height: number } | null;
} {
  const seen = new Set<string>();
  let changedPixels = 0;
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;
  for (const pixel of pixels) {
    if (!Number.isInteger(pixel.x) || !Number.isInteger(pixel.y) || pixel.x < 0 || pixel.x >= image.width || pixel.y < 0 || pixel.y >= image.height) {
      throw fail("O lote contém pixels fora dos limites do sprite.");
    }
    const color = decodeColor(pixel.color);
    const paletteColor = pixel.color.toUpperCase();
    if (manifest.palette.mode === "strict" && color[3] > 0 && !manifest.palette.colors.includes(paletteColor)) {
      throw fail(`A cor ${pixel.color} não está na paleta do projeto.`);
    }
    const key = `${pixel.x},${pixel.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const offset = (pixel.y * image.width + pixel.x) * 4;
    if (image.data[offset] !== color[0] || image.data[offset + 1] !== color[1] || image.data[offset + 2] !== color[2] || image.data[offset + 3] !== color[3]) {
      image.data[offset] = color[0];
      image.data[offset + 1] = color[1];
      image.data[offset + 2] = color[2];
      image.data[offset + 3] = color[3];
      changedPixels += 1;
      minX = Math.min(minX, pixel.x);
      minY = Math.min(minY, pixel.y);
      maxX = Math.max(maxX, pixel.x);
      maxY = Math.max(maxY, pixel.y);
    }
  }
  return {
    changedPixels,
    changedBounds: changedPixels === 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
  };
}

async function createNewProject(name: string, width: number, height: number, png?: Buffer): Promise<ProjectManifest> {
  validateDimensions(width, height);
  const { manifest, framePath } = createManifest(name, width, height);
  const directory = projectDirectory(manifest.id);
  await mkdir(directory, { recursive: true });
  await createProjectFiles(directory, manifest, framePath, png ?? createBlankPng(width, height));
  activeProjectId = manifest.id;
  return manifest;
}

async function listProjects(): Promise<Array<{ id: string; name: string; revision: number }>> {
  await mkdir(PROJECTS_ROOT, { recursive: true });
  const entries = await readdir(PROJECTS_ROOT, { withFileTypes: true });
  const projects = await Promise.all(entries
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(".framefolk"))
    .map(async (entry) => {
      try {
        const manifest = await readManifest(path.join(PROJECTS_ROOT, entry.name));
        return { id: manifest.id, name: manifest.name, revision: manifest.revision };
      } catch {
        return null;
      }
    }));
  return projects.filter((project): project is NonNullable<typeof project> => project !== null);
}

async function mutateFrame(
  projectId: string,
  frameId: string,
  baseRevision: number,
  mutate: (manifest: ProjectManifest, directory: string, asset: PixelAsset, frame: AnimationFrame) => Promise<{ changes: Array<{ path: string; content: Buffer | null }>; result?: unknown }>,
  assetId?: string,
): Promise<unknown> {
  return serializeMutation(async () => {
    const { directory, manifest } = await loadProject(projectId);
    if (manifest.revision !== baseRevision) {
      throw fail("O projeto mudou desde a última leitura. Atualize e tente novamente.", 409, "REVISION_CONFLICT");
    }
    const asset = assetId ? manifest.assets.find((item) => item.id === assetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const frame = findFrame(asset, frameId);
    const beforeMutation = JSON.stringify(manifest);
    const manifestBefore = structuredClone(manifest);
    const { changes, result } = await mutate(manifest, directory, asset, frame);
    if (changes.length === 0 && JSON.stringify(manifest) === beforeMutation) {
      return { project: summarizeProject(manifest), ...((result && typeof result === "object") ? result : {}) };
    }
    const project = await applyTransaction(directory, manifest, changes, manifestBefore);
    return { project, ...((result && typeof result === "object") ? result : {}) };
  });
}

async function mutateProject(
  projectId: string,
  baseRevision: number,
  mutate: (manifest: ProjectManifest, directory: string) => Promise<{ changes: Array<{ path: string; content: Buffer | null }>; result?: unknown }>,
): Promise<unknown> {
  return serializeMutation(async () => {
    const { directory, manifest } = await loadProject(projectId);
    if (manifest.revision !== baseRevision) {
      throw fail("O projeto mudou desde a última leitura. Atualize e tente novamente.", 409, "REVISION_CONFLICT");
    }
    const beforeMutation = JSON.stringify(manifest);
    const manifestBefore = structuredClone(manifest);
    const { changes, result } = await mutate(manifest, directory);
    if (changes.length === 0 && JSON.stringify(manifest) === beforeMutation) {
      return { project: summarizeProject(manifest), ...((result && typeof result === "object") ? result : {}) };
    }
    const project = await applyTransaction(directory, manifest, changes, manifestBefore);
    return { project, ...((result && typeof result === "object") ? result : {}) };
  });
}

async function handleApi(request: http.IncomingMessage, response: http.ServerResponse, url: URL): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "GET" && route === "/api/projects") {
    json(response, { projects: await listProjects(), activeProjectId });
    return true;
  }

  if (method === "POST" && route === "/api/project/new") {
    const body = await bodyJson(request);
    const width = Number(body.width ?? 32);
    const height = Number(body.height ?? 32);
    const manifest = await createNewProject(String(body.name ?? "Untitled project"), width, height);
    json(response, { project: summarizeProject(manifest) }, 201);
    return true;
  }

  if (method === "POST" && route === "/api/project/import") {
    const body = await bodyJson(request);
    if (typeof body.pngBase64 !== "string") throw fail("O PNG não foi recebido.");
    const buffer = Buffer.from(body.pngBase64, "base64");
    const image = decodePng(buffer);
    const name = String(body.name ?? "Imported sprite").replace(/\.png$/i, "");
    const manifest = await createNewProject(name, image.width, image.height, PNG.sync.write(image));
    json(response, { project: summarizeProject(manifest) }, 201);
    return true;
  }

  if (method === "POST" && route === "/api/asset/import") {
    const body = await bodyJson(request);
    if (typeof body.pngBase64 !== "string") throw fail("O PNG não foi recebido.");
    const image = decodePng(Buffer.from(body.pngBase64, "base64"));
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const assetId = randomUUID();
      const frameId = randomUUID();
      const framePath = `assets/sprites/${assetId}/${frameId}.png`;
      manifest.assets.push({
        id: assetId,
        kind: "sprite",
        name: String(body.name ?? "Imported art").replace(/\.png$/i, ""),
        width: image.width,
        height: image.height,
        frames: [{ id: frameId, file: framePath, durationTicks: 120 }],
      });
      return { changes: [{ path: framePath, content: PNG.sync.write(image) }], result: { assetId } };
    });
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/project/open") {
    const body = await bodyJson(request);
    const { manifest } = await loadProject(String(body.projectId ?? ""));
    activeProjectId = manifest.id;
    json(response, { project: summarizeProject(manifest) });
    return true;
  }

  if (method === "GET" && route === "/api/project") {
    const { manifest } = await loadProject();
    json(response, { project: summarizeProject(manifest) });
    return true;
  }

  if (method === "GET" && route === "/api/frame.png") {
    const requestedProjectId = url.searchParams.get("projectId") ?? undefined;
    const { directory, manifest } = await loadProject(requestedProjectId);
    const asset = url.searchParams.get("assetId")
      ? manifest.assets.find((item) => item.id === url.searchParams.get("assetId"))
      : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const frame = findFrame(asset, url.searchParams.get("frameId") ?? asset.frames[0].id);
    const png = await readFrame(directory, frame.file);
    response.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    response.end(png);
    return true;
  }

  if (method === "GET" && route === "/api/export/frame.png") {
    const { directory, manifest } = await loadProject();
    const asset = defaultAsset(manifest);
    const frame = findFrame(asset, url.searchParams.get("frameId") ?? asset.frames[0].id);
    const png = await readFrame(directory, frame.file);
    response.writeHead(200, {
      "content-type": "image/png",
      "content-disposition": `attachment; filename="${encodeURIComponent(asset.name)}-${asset.frames.findIndex((item) => item.id === frame.id) + 1}.png"`,
    });
    response.end(png);
    return true;
  }

  if (method === "POST" && route === "/api/draw") {
    const body = await bodyJson(request);
    const projectId = String(body.projectId ?? "");
    const frameId = String(body.frameId ?? "");
    const baseRevision = Number(body.baseRevision);
    const pixels = body.pixels;
    if (!Array.isArray(pixels) || pixels.length > MAX_DRAW_PIXELS) {
      throw fail(`Um lote pode alterar até ${MAX_DRAW_PIXELS} pixels.`);
    }
    const validatedPixels = pixels.map((value) => {
      const pixel = value as Partial<DrawPixel>;
      if (!Number.isInteger(pixel.x) || !Number.isInteger(pixel.y) || typeof pixel.color !== "string") {
        throw fail("Um pixel do lote está inválido.");
      }
      return { x: Number(pixel.x), y: Number(pixel.y), color: pixel.color };
    });
    const result = await mutateFrame(projectId, frameId, baseRevision, async (_manifest, directory, asset, frame) => {
      const image = decodePng(await readFrame(directory, frame.file));
      const change = applyPixels(_manifest, image, validatedPixels);
      if (change.changedPixels === 0) return { changes: [], result: change };
      return { changes: [{ path: frame.file, content: PNG.sync.write(image) }], result: change };
    });
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/agent/draw") {
    const body = await bodyJson(request);
    if (!Array.isArray(body.operations) || body.operations.length > 256) throw fail("Um lote pode conter até 256 operações.");
    const result = await mutateFrame(String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision), async (manifest, directory, asset, frame) => {
      const image = decodePng(await readFrame(directory, frame.file));
      let pixels: DrawPixel[];
      try {
        pixels = expandDrawingOperations(body.operations as DrawOperation[], asset.width, asset.height, image.data);
      } catch (issue) {
        throw fail(issue instanceof Error ? issue.message : "Operação de desenho inválida.");
      }
      const change = applyPixels(manifest, image, pixels);
      if (change.changedPixels === 0) return { changes: [], result: change };
      return { changes: [{ path: frame.file, content: PNG.sync.write(image) }], result: change };
    }, typeof body.assetId === "string" ? body.assetId : undefined);
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/undo") {
    const body = await bodyJson(request);
    const project = await serializeMutation(async () => {
      const { directory } = await loadProject(String(body.projectId ?? ""));
      return undoTransaction(directory, Number(body.baseRevision));
    });
    json(response, { project });
    return true;
  }

  if (method === "POST" && route === "/api/frame/add") {
    const body = await bodyJson(request);
    const result = await mutateFrame(String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision), async (_manifest, directory, asset, frame) => {
      if (asset.frames.length >= MAX_ANIMATION_FRAMES) throw fail(`O limite é ${MAX_ANIMATION_FRAMES} frames por animação.`);
      const source = await readFrame(directory, frame.file);
      const newFrameId = randomUUID();
      const relativePath = `assets/sprites/${asset.id}/${newFrameId}.png`;
      const newFrame = { id: newFrameId, file: relativePath, durationTicks: frame.durationTicks };
      const index = asset.frames.findIndex((item) => item.id === frame.id);
      asset.frames.splice(index + 1, 0, newFrame);
      asset.kind = "animation";
      return { changes: [{ path: relativePath, content: source }], result: { selectedFrameId: newFrameId } };
    }, typeof body.assetId === "string" ? body.assetId : undefined);
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/delete") {
    const body = await bodyJson(request);
    const result = await mutateFrame(String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision), async (_manifest, _directory, asset, frame) => {
      if (asset.frames.length <= 1) throw fail("Uma animação precisa manter pelo menos um frame.");
      asset.frames = asset.frames.filter((item) => item.id !== frame.id);
      return { changes: [{ path: frame.file, content: null }], result: { selectedFrameId: asset.frames[0].id } };
    }, typeof body.assetId === "string" ? body.assetId : undefined);
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/duration") {
    const body = await bodyJson(request);
    const durationTicks = Number(body.durationTicks);
    if (!Number.isInteger(durationTicks) || durationTicks < 1 || durationTicks > 1200) throw fail("A duração precisa ficar entre 1 e 1200 ticks.");
    const result = await mutateFrame(String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision), async (_manifest, _directory, _asset, frame) => {
      frame.durationTicks = durationTicks;
      return { changes: [] };
    }, typeof body.assetId === "string" ? body.assetId : undefined);
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/frame/move") {
    const body = await bodyJson(request);
    const direction = Number(body.direction);
    if (direction !== -1 && direction !== 1) throw fail("Direção de movimento inválida.");
    const result = await mutateFrame(String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision), async (_manifest, _directory, asset, frame) => {
      const index = asset.frames.findIndex((item) => item.id === frame.id);
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= asset.frames.length) throw fail("O frame não pode ser movido nessa direção.");
      [asset.frames[index], asset.frames[nextIndex]] = [asset.frames[nextIndex], asset.frames[index]];
      return { changes: [] };
    }, typeof body.assetId === "string" ? body.assetId : undefined);
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/timeline/scene/add") {
    const body = await bodyJson(request);
    const projectId = String(body.projectId ?? "");
    const assetId = String(body.assetId ?? "");
    const durationTicks = Number(body.durationTicks ?? 240);
    if (!Number.isInteger(durationTicks) || durationTicks < 5 || durationTicks > 3600) throw fail("A cena precisa durar entre 0,04 e 30 segundos.");
    const result = await mutateProject(projectId, Number(body.baseRevision), async (manifest) => {
      const timeline = manifest.timeline ?? { fps: 24 as const, outputScale: 4, scenes: [], soundtrack: null };
      if (timeline.scenes.length >= 20) throw fail("O limite inicial é 20 cenas por vídeo.");
      const frameTicks = 120 / timeline.fps;
      if (durationTicks % frameTicks !== 0) throw fail(`A duração precisa ser múltipla de ${frameTicks} ticks para o frame rate atual.`);
      const totalTicks = timeline.scenes.reduce((total, scene) => total + scene.durationTicks, 0);
      if (totalTicks + durationTicks > MAX_TIMELINE_TICKS) throw fail("A duração total do vídeo não pode passar de 30 segundos.");
      const asset = manifest.assets.find((item) => item.id === assetId);
      if (!asset) throw fail("Escolha um asset deste projeto para adicionar à cena.");
      const scene: VideoScene = {
        id: randomUUID(),
        durationTicks,
        layers: [{
          assetId: asset.id,
          x: Math.floor((manifest.canvas.width - asset.width) / 2),
          y: Math.floor((manifest.canvas.height - asset.height) / 2),
          scale: 1,
          playback: asset.kind === "animation" ? "loop" : "holdLast",
        }],
        transitionOut: { kind: "cut", durationTicks: 0 },
      };
      timeline.scenes.push(scene);
      manifest.timeline = timeline;
      return { changes: [], result: { sceneId: scene.id } };
    });
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/timeline/scene/delete") {
    const body = await bodyJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      if (!manifest.timeline) throw fail("O projeto ainda não tem uma timeline.");
      const previousCount = manifest.timeline.scenes.length;
      manifest.timeline.scenes = manifest.timeline.scenes.filter((scene) => scene.id !== body.sceneId);
      if (manifest.timeline.scenes.length === previousCount) throw fail("A cena não foi encontrada.", 404);
      return { changes: [] };
    });
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/timeline/scene/move") {
    const body = await bodyJson(request);
    const direction = Number(body.direction);
    if (direction !== -1 && direction !== 1) throw fail("Direção de movimento inválida.");
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const scenes = manifest.timeline?.scenes;
      if (!scenes) throw fail("O projeto ainda não tem uma timeline.");
      const index = scenes.findIndex((scene) => scene.id === body.sceneId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= scenes.length) throw fail("A cena não pode ser movida nessa direção.");
      [scenes[index], scenes[nextIndex]] = [scenes[nextIndex], scenes[index]];
      return { changes: [] };
    });
    json(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/timeline/scene/duration") {
    const body = await bodyJson(request);
    const durationTicks = Number(body.durationTicks);
    if (!Number.isInteger(durationTicks) || durationTicks < 5 || durationTicks > 3600) throw fail("A cena precisa durar entre 0,04 e 30 segundos.");
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const frameTicks = 120 / (manifest.timeline?.fps ?? 24);
      if (durationTicks % frameTicks !== 0) throw fail(`A duração precisa ser múltipla de ${frameTicks} ticks para o frame rate atual.`);
      const scene = manifest.timeline?.scenes.find((item) => item.id === body.sceneId);
      if (!scene) throw fail("A cena não foi encontrada.", 404);
      const totalTicks = manifest.timeline!.scenes.reduce((total, item) => total + item.durationTicks, 0);
      if (totalTicks - scene.durationTicks + durationTicks > MAX_TIMELINE_TICKS) throw fail("A duração total do vídeo não pode passar de 30 segundos.");
      scene.durationTicks = durationTicks;
      return { changes: [] };
    });
    json(response, result);
    return true;
  }

  if (method === "GET" && route === "/api/export/sprite-sheet.png") {
    const { directory, manifest } = await loadProject();
    const asset = defaultAsset(manifest);
    const columns = Math.min(8, asset.frames.length);
    const rows = Math.ceil(asset.frames.length / columns);
    const width = columns * asset.width;
    const height = rows * asset.height;
    if (width * height > 16_777_216) throw fail("A sprite sheet excederia o limite de memória inicial. Exporte menos frames por vez.", 413);
    const sheet = new PNG({ width, height });
    for (let index = 0; index < asset.frames.length; index += 1) {
      const image = decodePng(await readFrame(directory, asset.frames[index].file));
      PNG.bitblt(image, sheet, 0, 0, asset.width, asset.height, (index % columns) * asset.width, Math.floor(index / columns) * asset.height);
    }
    response.writeHead(200, {
      "content-type": "image/png",
      "content-disposition": `attachment; filename="${encodeURIComponent(asset.name)}-sheet.png"`,
    });
    response.end(PNG.sync.write(sheet));
    return true;
  }

  if (method === "GET" && route === "/api/export/sprite-sheet.json") {
    const { manifest } = await loadProject();
    const asset = defaultAsset(manifest);
    const columns = Math.min(8, asset.frames.length);
    const metadata = {
      frames: Object.fromEntries(asset.frames.map((frame, index) => [frame.id, {
        frame: { x: (index % columns) * asset.width, y: Math.floor(index / columns) * asset.height, w: asset.width, h: asset.height },
        durationTicks: frame.durationTicks,
        durationMs: frame.durationTicks * (1000 / manifest.timebase),
      }])),
      meta: { app: "Framefolk", image: `${asset.name}-sheet.png`, size: { w: columns * asset.width, h: Math.ceil(asset.frames.length / columns) * asset.height }, scale: 1 },
    };
    response.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${encodeURIComponent(asset.name)}-sheet.json"`,
    });
    response.end(JSON.stringify(metadata, null, 2));
    return true;
  }

  if (method === "POST" && route === "/api/export/save") {
    const body = await bodyJson(request);
    const projectId = String(body.projectId ?? "");
    const directory = projectDirectory(projectId);
    const manifest = await readManifest(directory);
    const asset = manifest.assets.find((item) => item.id === body.assetId) ?? defaultAsset(manifest);
    const target = String(body.target ?? "");
    const name = asset.name.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "sprite";
    const exportDirectory = path.join(directory, "exports");
    await mkdir(exportDirectory, { recursive: true });
    let filename: string;
    let output: Buffer;
    if (target === "frame") {
      const frame = findFrame(asset, String(body.frameId ?? asset.frames[0].id));
      filename = `${name}-${asset.frames.findIndex((item) => item.id === frame.id) + 1}-${randomUUID().slice(0, 8)}.png`;
      output = await readFrame(directory, frame.file);
    } else if (target === "spriteSheet") {
      const columns = Math.min(8, asset.frames.length);
      const rows = Math.ceil(asset.frames.length / columns);
      const width = columns * asset.width;
      const height = rows * asset.height;
      if (width * height > 16_777_216) throw fail("A sprite sheet excederia o limite de memória inicial.", 413);
      const sheet = new PNG({ width, height });
      for (let index = 0; index < asset.frames.length; index += 1) {
        const image = decodePng(await readFrame(directory, asset.frames[index].file));
        PNG.bitblt(image, sheet, 0, 0, asset.width, asset.height, (index % columns) * asset.width, Math.floor(index / columns) * asset.height);
      }
      filename = `${name}-sheet-${randomUUID().slice(0, 8)}.png`;
      output = PNG.sync.write(sheet);
    } else if (target === "metadata") {
      const columns = Math.min(8, asset.frames.length);
      const metadata = {
        frames: Object.fromEntries(asset.frames.map((frame, index) => [frame.id, {
          frame: { x: (index % columns) * asset.width, y: Math.floor(index / columns) * asset.height, w: asset.width, h: asset.height },
          durationTicks: frame.durationTicks,
          durationMs: frame.durationTicks * (1000 / manifest.timebase),
        }])),
        meta: { app: "Framefolk", image: `${name}-sheet.png`, size: { w: columns * asset.width, h: Math.ceil(asset.frames.length / columns) * asset.height }, scale: 1 },
      };
      filename = `${name}-sheet-${randomUUID().slice(0, 8)}.json`;
      output = Buffer.from(`${JSON.stringify(metadata, null, 2)}\n`, "utf8");
    } else {
      throw fail("Escolha frame, spriteSheet ou metadata para exportar.");
    }
    const outputPath = path.join(exportDirectory, filename);
    await writeFile(outputPath, output);
    json(response, { path: outputPath, filename, format: target, bytes: output.length });
    return true;
  }

  return false;
}

async function serveStatic(request: http.IncomingMessage, response: http.ServerResponse, url: URL): Promise<void> {
  const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
  const distDirectory = path.resolve(currentDirectory, "../dist");
  const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const normalized = path.normalize(requestedPath).replace(/^([/\\])+/, "");
  const filePath = path.resolve(distDirectory, normalized);
  if (!filePath.startsWith(`${distDirectory}${path.sep}`) && filePath !== path.join(distDirectory, "index.html")) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  const fileStat = await stat(filePath).catch(() => null);
  if (!fileStat?.isFile()) {
    response.writeHead(404).end("Not found. Run npm run build first.");
    return;
  }
  response.writeHead(200, { "content-type": MIME_BY_EXTENSION[path.extname(filePath)] ?? "application/octet-stream" });
  createReadStream(filePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      const handled = await handleApi(request, response, url);
      if (!handled) json(response, { error: "Rota não encontrada." }, 404);
      return;
    }
    const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
    const builtIndex = path.resolve(currentDirectory, "../dist/index.html");
    if (await stat(builtIndex).then(() => true).catch(() => false)) await serveStatic(request, response, url);
    else json(response, { error: "Abra o studio pelo servidor de desenvolvimento." }, 404);
  } catch (error) {
    const issue = error as ApiError;
    json(response, { error: issue.message || "Erro interno.", code: issue.code }, issue.status ?? 400);
  }
});

let serviceStart: Promise<void> | null = null;

export function startLocalService(): Promise<void> {
  if (serviceStart) return serviceStart;
  serviceStart = (async () => {
    await mkdir(PROJECTS_ROOT, { recursive: true });
    const existingProjects = await listProjects();
    if (existingProjects.length > 0) activeProjectId = existingProjects[0].id;
    else await createNewProject("My first sprite", 32, 32);
    await new Promise<void>((resolve, reject) => {
      const onError = async (error: NodeJS.ErrnoException) => {
        if (error.code === "EADDRINUSE") {
          try {
            const response = await fetch(`http://127.0.0.1:${PORT}/api/projects`);
            if (response.ok) { server.off("error", onError); resolve(); return; }
          } catch { /* the occupied port is not a Framefolk service */ }
        }
        reject(error);
      };
      server.on("error", onError);
      server.listen(PORT, "127.0.0.1", () => {
        server.off("error", onError);
        process.stderr.write(`Framefolk local service: http://127.0.0.1:${PORT}\n`);
        resolve();
      });
    });
  })().catch((error) => {
    serviceStart = null;
    throw error;
  });
  return serviceStart;
}

