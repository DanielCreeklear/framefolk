import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { PNG } from "pngjs";
import { startLocalService } from "./server.js";
import { createAnimationContactSheet } from "./core/animation-preview.js";
import { createMotionPlan, type MotionAction } from "./core/motion-plan.js";
import type { DrawOperation } from "./core/drawing.js";
import type { PlaybackMode } from "./core/types.js";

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
  const server = new McpServer({ name: "framefolk", version: "0.1.15" });

  server.registerTool("animation_plan", {
    description: "Create a compact pixel-art motion plan before drawing. Use it when actual subject movement is requested; camera moves, cuts, and fades do not count as character animation. Draw key poses first, then original breakdown poses; do not rely on duplicated frames or generic pixel tweening.",
    inputSchema: z.object({
      action: z.enum(["idle", "walk", "run", "jump", "attack", "turn", "interact", "custom"]),
      description: z.string().trim().max(500).default(""),
      looping: z.boolean().default(false),
    }),
  }, async ({ action, description, looping }) => textResult(createMotionPlan(action as MotionAction, description, looping)));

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
        const item = asset as { id: string; kind: string; name: string; width: number; height: number; playbackMode?: string; referenceRole?: string; tags?: unknown[]; layers?: Array<{ id: string; name: string; visible: boolean; opacity: number }>; paletteCycles?: unknown[]; frames: Array<{ id: string; durationTicks: number; keyPose?: boolean }> };
        return {
          id: item.id,
          kind: item.kind,
          name: item.name,
          referenceRole: item.referenceRole ?? null,
          width: item.width,
          height: item.height,
          playbackMode: item.playbackMode ?? "loop",
          tags: item.tags ?? [],
          layers: item.layers ?? [],
          paletteCycles: item.paletteCycles ?? [],
          frames: item.frames.map((frame) => ({ id: frame.id, durationTicks: frame.durationTicks, keyPose: frame.keyPose ?? false })),
        };
      }),
      timeline: project.timeline ? {
        fps: (project.timeline as { fps: number }).fps,
        scenes: (project.timeline as { scenes: Array<{ id: string; durationTicks: number; transitionOut: unknown; layers: Array<{ id?: string; name?: string; assetId: string; x: number; y: number; scale: number; playback: string }> }> }).scenes
          .map((scene) => ({
            id: scene.id,
            durationTicks: scene.durationTicks,
            transitionOut: scene.transitionOut,
            layers: scene.layers.map((layer) => ({ id: layer.id, name: layer.name, assetId: layer.assetId, x: layer.x, y: layer.y, scale: layer.scale, playback: layer.playback })),
          })),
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

  server.registerTool("asset_reference_edit", {
    description: "Mark an imported or existing project asset as a character, background, style, pose, or prop reference. Reference assets are intentionally rejected when adding a video scene until they are converted back to artwork.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      referenceRole: z.enum(["character", "background", "style", "pose", "prop"]).nullable(),
    }),
  }, async ({ projectId, assetId, baseRevision, referenceRole }) => safely(async () => {
    return jsonApi("/api/asset/reference-role", { projectId, assetId, baseRevision, referenceRole });
  }, textResult));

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
      let elapsedTicks = asset.frames.slice(0, startIndex).reduce((total, frame) => total + frame.durationTicks, 0);
      const images = await Promise.all(frames.map(async (frame, index) => {
        const params = new URLSearchParams({ projectId: project.id, assetId, frameId: frame.id, tick: String(elapsedTicks) });
        elapsedTicks += frame.durationTicks;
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

  server.registerTool("animation_review", {
    description: "Run a local, token-free motion check for duplicate frames, abrupt changes affecting over a quarter of visible pixels, and loop-seam changes. The result identifies frame pairs for review; it is not an aesthetic score. Inspect those poses, the contact sheet, and playback.",
    inputSchema: z.object({ projectId: z.string().uuid(), assetId: z.string().uuid() }),
  }, async ({ projectId, assetId }) => safely(async () => {
    return jsonApi("/api/animation/review", { projectId, assetId });
  }, textResult));

  server.registerTool("asset_draw", {
    description: "Apply one atomic, undoable batch of bounded pixel operations to the selected layer or base image: pixel runs, rectangles, ellipses, lines, horizontal mirroring, and color replacement. Put mirrorX after the edits to mirror. Pass the latest revision. The response contains changed bounds and counts, not pixel data.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid(),
      frameId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      layerId: z.string().uuid().optional(),
      operations: z.array(drawingOperation).min(1).max(256),
    }),
  }, async ({ projectId, assetId, frameId, baseRevision, layerId, operations }) => safely(async () => {
    return jsonApi("/api/agent/draw", { projectId, assetId, frameId, baseRevision, layerId, operations: operations as DrawOperation[] });
  }, textResult));

  server.registerTool("animation_edit", {
    description: "Duplicate, delete, reorder, or retime one frame; mark key poses and choose playback direction. Each call is one undoable revision; pass the latest revision.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid(),
      frameId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["duplicateFrame", "deleteFrame", "moveFrame", "setDuration", "setKeyPose", "setPlayback"]),
      direction: z.union([z.literal(-1), z.literal(1)]).optional(),
      durationTicks: z.number().int().positive().max(1200).optional(),
      keyPose: z.boolean().optional(),
      playbackMode: z.enum(["loop", "once", "pingPong", "pingPongReverse"]).optional(),
    }),
  }, async ({ projectId, assetId, frameId, baseRevision, operation, direction, durationTicks, keyPose, playbackMode }) => safely(async () => {
    const route = operation === "duplicateFrame" ? "/api/frame/add"
      : operation === "deleteFrame" ? "/api/frame/delete"
        : operation === "moveFrame" ? "/api/frame/move"
          : operation === "setDuration" ? "/api/frame/duration"
            : operation === "setKeyPose" ? "/api/frame/key-pose" : "/api/animation/settings";
    return jsonApi(route, { projectId, assetId, frameId, baseRevision, direction, durationTicks, keyPose, playbackMode });
  }, textResult));

  server.registerTool("animation_tag_edit", {
    description: "Create or remove named frame ranges with their own direction and repeat behavior, such as idle, reveal, or loop sections.",
    inputSchema: z.object({
      projectId: z.string().uuid(), assetId: z.string().uuid(), baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["add", "delete"]), frameId: z.string().uuid().optional(), tagId: z.string().uuid().optional(),
      name: z.string().trim().min(1).max(40).optional(), fromFrameId: z.string().uuid().optional(), toFrameId: z.string().uuid().optional(),
      playbackMode: z.enum(["loop", "once", "pingPong", "pingPongReverse"]).optional(), repeatCount: z.number().int().min(0).max(100).optional(),
    }),
  }, async ({ projectId, assetId, baseRevision, operation, frameId, tagId, name, fromFrameId, toFrameId, playbackMode, repeatCount }) => safely(async () => {
    const route = operation === "add" ? "/api/animation/tag/add" : "/api/animation/tag/delete";
    return jsonApi(route, { projectId, assetId, baseRevision, frameId, tagId, name, fromFrameId, toFrameId, playbackMode: playbackMode as PlaybackMode | undefined, repeatCount });
  }, textResult));

  server.registerTool("layer_edit", {
    description: "Add, remove, reorder, hide, rename, or adjust the opacity of editable animation layers.",
    inputSchema: z.object({
      projectId: z.string().uuid(), assetId: z.string().uuid(), baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["add", "delete", "move", "update"]), layerId: z.string().uuid().optional(),
      name: z.string().max(80).optional(), visible: z.boolean().optional(), opacity: z.number().min(0).max(1).optional(),
      direction: z.union([z.literal(-1), z.literal(1)]).optional(),
    }),
  }, async ({ projectId, assetId, baseRevision, operation, layerId, name, visible, opacity, direction }) => safely(async () => {
    const route = operation === "add" ? "/api/layer/add"
      : operation === "delete" ? "/api/layer/delete"
        : operation === "move" ? "/api/layer/move" : "/api/layer/update";
    return jsonApi(route, { projectId, assetId, baseRevision, layerId, name, visible, opacity, direction });
  }, textResult));

  server.registerTool("palette_cycle_edit", {
    description: "Add or remove a color cycle for animated pixel effects such as water, lights, fire, or shimmer. Add cycles only when the requested art calls for the effect.",
    inputSchema: z.object({
      projectId: z.string().uuid(), assetId: z.string().uuid(), frameId: z.string().uuid(), baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["add", "delete"]), cycleId: z.string().uuid().optional(), name: z.string().max(40).optional(),
      colors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(2).max(16).optional(),
      stepTicks: z.number().int().min(1).max(1200).optional(), direction: z.enum(["forward", "reverse"]).optional(),
    }),
  }, async ({ projectId, assetId, frameId, baseRevision, operation, cycleId, name, colors, stepTicks, direction }) => safely(async () => {
    const route = operation === "add" ? "/api/palette-cycle/add" : "/api/palette-cycle/delete";
    return jsonApi(route, { projectId, assetId, frameId, baseRevision, operation, cycleId, name, colors, stepTicks, direction });
  }, textResult));

  server.registerTool("timeline_edit", {
    description: "Add, remove, reorder, or retime scenes; add and position up to eight independent artwork layers per scene; and set a cut or fade. Keep backgrounds, characters, and props as separate project assets when continuity matters. Reference assets cannot be placed in a scene until converted back to artwork.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      baseRevision: z.number().int().nonnegative(),
      operation: z.enum(["addScene", "deleteScene", "moveScene", "setDuration", "addLayer", "updateLayer", "deleteLayer", "moveLayer", "setTransition"]),
      sceneId: z.string().uuid().optional(),
      layerId: z.string().optional(),
      assetId: z.string().uuid().optional(),
      direction: z.union([z.literal(-1), z.literal(1)]).optional(),
      durationTicks: z.number().int().min(0).max(3600).optional(),
      x: z.number().int().min(-4096).max(4096).optional(),
      y: z.number().int().min(-4096).max(4096).optional(),
      scale: z.number().int().min(1).max(8).optional(),
      playback: z.enum(["loop", "once", "holdLast", "pingPong", "pingPongReverse"]).optional(),
      transition: z.enum(["cut", "fade"]).optional(),
    }),
  }, async ({ projectId, baseRevision, operation, sceneId, layerId, assetId, direction, durationTicks, x, y, scale, playback, transition }) => safely(async () => {
    const route = operation === "addScene" ? "/api/timeline/scene/add"
      : operation === "deleteScene" ? "/api/timeline/scene/delete"
        : operation === "moveScene" ? "/api/timeline/scene/move"
          : operation === "setDuration" ? "/api/timeline/scene/duration"
            : operation === "addLayer" ? "/api/timeline/scene/layer/add"
              : operation === "updateLayer" ? "/api/timeline/scene/layer/update"
                : operation === "deleteLayer" ? "/api/timeline/scene/layer/delete"
                  : operation === "moveLayer" ? "/api/timeline/scene/layer/move" : "/api/timeline/scene/transition";
    return jsonApi(route, { projectId, baseRevision, sceneId, layerId, assetId, direction, durationTicks, x, y, scale, playback, kind: transition });
  }, textResult));

  server.registerTool("project_undo", {
    description: "Undo the most recent accepted project transaction. Pass the current project revision to prevent undoing over a newer edit.",
    inputSchema: z.object({ projectId: z.string().uuid(), baseRevision: z.number().int().nonnegative() }),
  }, async ({ projectId, baseRevision }) => safely(async () => {
    return jsonApi("/api/undo", { projectId, baseRevision });
  }, textResult));

  server.registerTool("project_export", {
    description: "Export a PNG frame, sprite sheet, sprite-sheet metadata, or a deterministic composed PNG sequence to the project's exports directory. The sequence can be used to encode video in a host-independent tool.",
    inputSchema: z.object({
      projectId: z.string().uuid(),
      assetId: z.string().uuid().optional(),
      frameId: z.string().uuid().optional(),
      target: z.enum(["frame", "spriteSheet", "metadata", "sequence"]),
    }),
  }, async ({ projectId, assetId, frameId, target }) => safely(async () => {
    if (target === "sequence") return jsonApi("/api/export/sequence", { projectId, assetId });
    return jsonApi("/api/export/save", { projectId, assetId, frameId, target });
  }, textResult));

  return server;
}

await ensureLocalService();
void serveStdio(createServer);
