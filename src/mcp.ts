import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { PNG } from "pngjs";
import { startLocalService } from "./server.js";
import { createAnimationContactSheet } from "./core/animation-preview.js";
import type { DrawOperation } from "./core/drawing.js";

const SERVICE_URL = `http://127.0.0.1:${process.env.FRAMEFOLK_PORT ?? 3147}`;

async function ensureLocalService(): Promise<void> {
  try {
    const response = await fetch(`${SERVICE_URL}/api/projects`);
    if (response.ok) return;
  } catch { /* start the local service below */ }
  await startLocalService();
  const response = await fetch(`${SERVICE_URL}/api/projects`);
  if (!response.ok) throw new Error("O serviço local do Framefolk não respondeu.");
}

async function requestApi(route: string, body?: Record<string, unknown>): Promise<Response> {
  const response = await fetch(`${SERVICE_URL}${route}`, body
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  return response;
}

async function jsonApi(route: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await requestApi(route, body);
  const result = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(String(result.error ?? `Framefolk local service returned ${response.status}.`));
  return result;
}

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

function errorResult(error: unknown) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Framefolk operation failed." }],
  };
}

async function safely<T>(operation: () => Promise<T>, format: (value: T) => ReturnType<typeof textResult>) {
  try { return format(await operation()); }
  catch (error) { return errorResult(error); }
}

const drawingOperation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("setPixelRun"), x: z.number().int(), y: z.number().int(), colors: z.array(z.string()).min(1).max(512) }),
  z.object({ op: z.literal("fillRect"), x: z.number().int(), y: z.number().int(), width: z.number().int().positive(), height: z.number().int().positive(), color: z.string() }),
  z.object({ op: z.literal("ellipse"), x: z.number().int(), y: z.number().int(), width: z.number().int().positive(), height: z.number().int().positive(), color: z.string(), filled: z.boolean() }),
  z.object({ op: z.literal("line"), x1: z.number().int(), y1: z.number().int(), x2: z.number().int(), y2: z.number().int(), color: z.string() }),
  z.object({ op: z.literal("mirrorX") }),
  z.object({
    op: z.literal("replaceColor"),
    from: z.string(),
    to: z.string(),
    region: z.object({ x: z.number().int(), y: z.number().int(), width: z.number().int().positive(), height: z.number().int().positive() }).optional(),
  }),
]);

function createServer(): McpServer {
  const server = new McpServer({ name: "framefolk", version: "0.1.3" });

  server.registerTool("project_create", {
    description: "Create and activate a blank local pixel-art project. Canvas edges must be between 1 and 512 pixels. Returns the new project and initial frame IDs.",
    inputSchema: z.object({
      name: z.string().trim().min(1).max(100).default("Untitled pixel art project"),
      width: z.number().int().min(1).max(512).default(32),
      height: z.number().int().min(1).max(512).default(32),
    }),
  }, async ({ name, width, height }) => safely(async () => {
    return jsonApi("/api/project/new", { name, width, height });
  }, textResult));

  server.registerTool("project_inspect", {
    description: "Read the active Framefolk project's dimensions, palette, assets, animation frames, video scenes, and revision. Returns metadata only; it never includes full pixel data.",
    inputSchema: z.object({}),
  }, async () => safely(async () => {
    const result = await jsonApi("/api/project");
    const project = result.project as { id: string; name: string; revision: number; canvas: unknown; palette: unknown; assets: unknown[]; timeline?: unknown };
    return {
      projectId: project.id,
      name: project.name,
      revision: project.revision,
      canvas: project.canvas,
      palette: project.palette,
      assets: project.assets.map((asset) => {
        const item = asset as { id: string; kind: string; name: string; width: number; height: number; frames: Array<{ id: string; durationTicks: number }> };
        return {
          id: item.id,
          kind: item.kind,
          name: item.name,
          width: item.width,
          height: item.height,
          frames: item.frames.map((frame) => ({ id: frame.id, durationTicks: frame.durationTicks })),
        };
      }),
      timeline: project.timeline ? {
        fps: (project.timeline as { fps: number }).fps,
        scenes: (project.timeline as { scenes: Array<{ id: string; durationTicks: number; layers: Array<{ assetId: string }> }> }).scenes
          .map((scene) => ({ id: scene.id, durationTicks: scene.durationTicks, layers: scene.layers.map((layer) => layer.assetId) })),
      } : null,
    };
  }, textResult));

  server.registerTool("asset_create", {
    description: "Create a blank still or animation asset in a project without opening the Studio. Dimensions default to the project canvas. Use it for any new independent asset or animation, as appropriate to the project.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      name: z.string().trim().min(1).max(100),
      kind: z.enum(["sprite", "animation"]).default("sprite"),
      width: z.number().int().min(1).max(512).optional(),
      height: z.number().int().min(1).max(512).optional(),
    }),
  }, async ({ projectId, baseRevision, name, kind, width, height }) => safely(async () => {
    const result = await jsonApi("/api/asset/new", { projectId, baseRevision, name, kind, width, height });
    const project = result.project as { revision: number };
    return {
      projectId,
      revision: project.revision,
      assetId: result.assetId,
      frameId: result.frameId,
      name: result.name,
      kind: result.kind,
      width: result.width,
      height: result.height,
    };
  }, textResult));

  server.registerTool("asset_preview", {
    description: "Return a small pixel-perfect preview of one asset frame. Use scale 2-4 only when inspecting pixel clusters; the default is a compact native preview.",
    inputSchema: z.object({
      projectId: z.string().uuid().optional(),
      assetId: z.string().uuid().optional(),
      frameId: z.string().uuid().optional(),
      scale: z.number().int().min(1).max(4).default(1),
    }),
  }, async ({ projectId, assetId, frameId, scale }) => {
    try {
      const params = new URLSearchParams();
      if (projectId) params.set("projectId", projectId);
      if (assetId) params.set("assetId", assetId);
      if (frameId) params.set("frameId", frameId);
      const response = await requestApi(`/api/frame.png?${params.toString()}`);
      if (!response.ok) throw new Error("Frame não encontrado no projeto.");
      const image = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
      const previewScale = Math.min(1, 128 / Math.max(image.width, image.height)) * scale;
      const width = Math.max(1, Math.round(image.width * previewScale));
      const height = Math.max(1, Math.round(image.height * previewScale));
      const preview = new PNG({ width, height });
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const sourceX = Math.floor(x / previewScale);
          const sourceY = Math.floor(y / previewScale);
          const sourceOffset = (sourceY * image.width + sourceX) * 4;
          const targetOffset = (y * width + x) * 4;
          image.data.copy(preview.data, targetOffset, sourceOffset, sourceOffset + 4);
        }
      }
      return {
        content: [
          { type: "text" as const, text: `Preview ${image.width}×${image.height}; displayed at ${width}×${height} (scale ${scale}).` },
          { type: "image" as const, mimeType: "image/png", data: PNG.sync.write(preview).toString("base64") },
        ],
      };
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("animation_preview", {
    description: "Return a compact contact sheet of consecutive animation frames to review actual frame-to-frame motion. Use only for animation assets; use asset_preview for still artwork.",
    inputSchema: z.object({
      assetId: z.string().uuid(),
      startIndex: z.number().int().min(0).default(0),
      frameCount: z.number().int().min(1).max(24).default(24),
    }),
  }, async ({ assetId, startIndex, frameCount }) => {
    try {
      const result = await jsonApi("/api/project");
      const project = result.project as { id: string; assets: Array<{ id: string; kind: string; frames: Array<{ id: string; durationTicks: number }> }> };
      const asset = project.assets.find((item) => item.id === assetId);
      if (!asset) throw new Error("O asset não existe no projeto ativo.");
      if (asset.kind !== "animation" || asset.frames.length < 2) {
        throw new Error("Este asset ainda não tem frames suficientes para revisar movimento.");
      }
      if (startIndex >= asset.frames.length) throw new Error("O índice inicial está depois do último frame.");

      const frames = asset.frames.slice(startIndex, startIndex + frameCount);
      const images = await Promise.all(frames.map(async (frame, index) => {
        const params = new URLSearchParams({ projectId: project.id, assetId, frameId: frame.id });
        const response = await requestApi(`/api/frame.png?${params.toString()}`);
        if (!response.ok) throw new Error(`O frame ${startIndex + index + 1} não pôde ser carregado.`);
        return Buffer.from(await response.arrayBuffer());
      }));
      const contactSheet = createAnimationContactSheet(images);
      const endIndex = startIndex + frames.length;
      return {
        content: [
          { type: "text" as const, text: `Frames ${startIndex + 1}-${endIndex} de ${asset.frames.length}, na ordem de reprodução. Revise a mudança de pose entre quadros; use a reprodução do Studio para avaliar o ritmo.` },
          { type: "image" as const, mimeType: "image/png", data: contactSheet.toString("base64") },
        ],
      };
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("asset_draw", {
    description: "Apply one atomic, undoable batch of bounded pixel operations: pixel runs, rectangles, ellipses, lines, horizontal mirroring, and color replacement. Put mirrorX after the edits to mirror. Pass the latest revision. The response contains changed bounds and counts, not pixel data.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid(),
      frameId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      operations: z.array(drawingOperation).min(1).max(256),
    }),
  }, async ({ projectId, assetId, frameId, baseRevision, operations }) => safely(async () => {
    return jsonApi("/api/agent/draw", { projectId, assetId, frameId, baseRevision, operations: operations as DrawOperation[] });
  }, textResult));

  server.registerTool("animation_edit", {
    description: "Duplicate, delete, reorder, or retime one frame. Each call is one undoable revision; pass the latest revision from project_inspect or the last edit result.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid(),
      frameId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["duplicateFrame", "deleteFrame", "moveFrame", "setDuration"]),
      direction: z.union([z.literal(-1), z.literal(1)]).optional(),
      durationTicks: z.number().int().positive().max(1200).optional(),
    }),
  }, async ({ projectId, assetId, frameId, baseRevision, operation, direction, durationTicks }) => safely(async () => {
    const route = operation === "duplicateFrame" ? "/api/frame/add"
      : operation === "deleteFrame" ? "/api/frame/delete"
        : operation === "moveFrame" ? "/api/frame/move" : "/api/frame/duration";
    return jsonApi(route, { projectId, assetId, frameId, baseRevision, direction, durationTicks });
  }, textResult));

  server.registerTool("timeline_edit", {
    description: "Add, remove, reorder, or retime a scene in the simple pixel-art video timeline. A new scene references an existing still or animation asset.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["addScene", "deleteScene", "moveScene", "setDuration"]),
      sceneId: z.string().uuid().optional(),
      assetId: z.string().uuid().optional(),
      direction: z.union([z.literal(-1), z.literal(1)]).optional(),
      durationTicks: z.number().int().positive().max(3600).optional(),
    }),
  }, async ({ projectId, baseRevision, operation, sceneId, assetId, direction, durationTicks }) => safely(async () => {
    const route = operation === "addScene" ? "/api/timeline/scene/add"
      : operation === "deleteScene" ? "/api/timeline/scene/delete"
        : operation === "moveScene" ? "/api/timeline/scene/move" : "/api/timeline/scene/duration";
    return jsonApi(route, { projectId, baseRevision, sceneId, assetId, direction, durationTicks });
  }, textResult));

  server.registerTool("project_undo", {
    description: "Undo the most recent accepted project transaction. Pass the current project revision to prevent undoing over a newer edit.",
    inputSchema: z.object({ projectId: z.string().uuid(), baseRevision: z.number().int().nonnegative() }),
  }, async ({ projectId, baseRevision }) => safely(async () => {
    return jsonApi("/api/undo", { projectId, baseRevision });
  }, textResult));

  server.registerTool("project_export", {
    description: "Export a PNG frame, sprite sheet, or sprite-sheet metadata file to the project's exports directory. Short video export is available in the studio.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid().optional(),
      frameId: z.string().uuid().optional(),
      target: z.enum(["frame", "spriteSheet", "metadata"]),
    }),
  }, async ({ projectId, assetId, frameId, target }) => safely(async () => {
    return jsonApi("/api/export/save", { projectId, assetId, frameId, target });
  }, textResult));

  return server;
}

await ensureLocalService();
void serveStdio(createServer);
