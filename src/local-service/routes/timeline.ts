import { randomUUID } from "node:crypto";
import type http from "node:http";
import type { SceneLayer, VideoScene } from "../../core/types.js";
import { fail, readJson, sendJson } from "../http.js";
import { mutateProject } from "../project-workspace.js";

const MAX_SCENES = 20;
const MAX_TIMELINE_TICKS = 3_600;

export async function handleTimelineRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  if (request.method !== "POST") return false;

  if (url.pathname === "/api/timeline/scene/add") {
    const body = await readJson(request);
    const projectId = String(body.projectId ?? "");
    const assetId = String(body.assetId ?? "");
    const durationTicks = Number(body.durationTicks ?? 240);
    if (!Number.isInteger(durationTicks) || durationTicks < 5 || durationTicks > MAX_TIMELINE_TICKS) {
      throw fail("A cena precisa durar entre 0,04 e 30 segundos.");
    }

    const result = await mutateProject(projectId, Number(body.baseRevision), async (manifest) => {
      const timeline = manifest.timeline ?? { fps: 24 as const, outputScale: 4, scenes: [], soundtrack: null };
      if (timeline.scenes.length >= MAX_SCENES) throw fail(`O limite inicial é ${MAX_SCENES} cenas por vídeo.`);
      const frameTicks = 120 / timeline.fps;
      if (durationTicks % frameTicks !== 0) throw fail(`A duração precisa ser múltipla de ${frameTicks} ticks para o frame rate atual.`);
      const totalTicks = timeline.scenes.reduce((total, scene) => total + scene.durationTicks, 0);
      if (totalTicks + durationTicks > MAX_TIMELINE_TICKS) throw fail("A duração total do vídeo não pode passar de 30 segundos.");
      const asset = manifest.assets.find((item) => item.id === assetId);
      if (!asset) throw fail("Escolha um asset deste projeto para adicionar à cena.");
      if (asset.referenceRole) throw fail("Esta imagem está marcada como referência. Transforme-a em arte antes de colocá-la na cena.");

      const scene: VideoScene = {
        id: randomUUID(),
        durationTicks,
        layers: [{
          id: randomUUID(),
          name: asset.name,
          assetId: asset.id,
          x: Math.floor((manifest.canvas.width - asset.width) / 2),
          y: Math.floor((manifest.canvas.height - asset.height) / 2),
          scale: 1,
          playback: asset.kind === "animation" ? asset.playbackMode ?? "loop" : "holdLast",
        }],
        transitionOut: { kind: "cut", durationTicks: 0 },
      };
      timeline.scenes.push(scene);
      manifest.timeline = timeline;
      return { changes: [], result: { sceneId: scene.id } };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/layer/add") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const scene = manifest.timeline?.scenes.find((item) => item.id === body.sceneId);
      if (!scene) throw fail("A cena não existe neste projeto.", 404);
      if (scene.layers.length >= 8) throw fail("O limite é 8 camadas por cena.");
      const asset = manifest.assets.find((item) => item.id === body.assetId);
      if (!asset) throw fail("Escolha um asset deste projeto.");
      if (asset.referenceRole) throw fail("Esta imagem está marcada como referência. Transforme-a em arte antes de colocá-la na cena.");
      const layer = {
        id: randomUUID(),
        name: asset.name,
        assetId: asset.id,
        x: Math.floor((manifest.canvas.width - asset.width) / 2),
        y: Math.floor((manifest.canvas.height - asset.height) / 2),
        scale: 1,
        playback: asset.kind === "animation" ? asset.playbackMode ?? "loop" as const : "holdLast" as const,
      };
      scene.layers.push(layer);
      return { changes: [], result: { layerId: layer.id } };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/layer/update") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const scene = manifest.timeline?.scenes.find((item) => item.id === body.sceneId);
      if (!scene) throw fail("A cena não existe neste projeto.", 404);
      const layer = scene.layers.find((item) => item.id === body.layerId);
      if (!layer) throw fail("A camada não existe nesta cena.", 404);
      const x = body.x === undefined ? layer.x : Number(body.x);
      const y = body.y === undefined ? layer.y : Number(body.y);
      const scale = body.scale === undefined ? layer.scale : Number(body.scale);
      if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > 4096 || Math.abs(y) > 4096
        || !Number.isInteger(scale) || scale < 1 || scale > 8) {
        throw fail("Use posições inteiras entre −4096 e 4096 e escala inteira entre 1 e 8.");
      }
      if (body.playback !== undefined && !["loop", "once", "holdLast", "pingPong", "pingPongReverse"].includes(String(body.playback))) {
        throw fail("Escolha um modo de reprodução válido.");
      }
      layer.x = x;
      layer.y = y;
      layer.scale = scale;
      if (body.playback) layer.playback = body.playback as SceneLayer["playback"];
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/layer/delete") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const scene = manifest.timeline?.scenes.find((item) => item.id === body.sceneId);
      if (!scene) throw fail("A cena não existe neste projeto.", 404);
      if (scene.layers.length === 1) throw fail("Uma cena precisa manter pelo menos uma camada.");
      const previousCount = scene.layers.length;
      scene.layers = scene.layers.filter((item) => item.id !== body.layerId);
      if (scene.layers.length === previousCount) throw fail("A camada não existe nesta cena.", 404);
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/layer/move") {
    const body = await readJson(request);
    const direction = Number(body.direction);
    if (direction !== -1 && direction !== 1) throw fail("Direção de camada inválida.");
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const scene = manifest.timeline?.scenes.find((item) => item.id === body.sceneId);
      if (!scene) throw fail("A cena não existe neste projeto.", 404);
      const index = scene.layers.findIndex((item) => item.id === body.layerId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= scene.layers.length) throw fail("A camada não pode ser movida nessa direção.");
      [scene.layers[index], scene.layers[nextIndex]] = [scene.layers[nextIndex], scene.layers[index]];
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/delete") {
    const body = await readJson(request);
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      if (!manifest.timeline) throw fail("O projeto ainda não tem uma timeline.");
      const previousCount = manifest.timeline.scenes.length;
      manifest.timeline.scenes = manifest.timeline.scenes.filter((scene) => scene.id !== body.sceneId);
      if (manifest.timeline.scenes.length === previousCount) throw fail("A cena não foi encontrada.", 404);
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/move") {
    const body = await readJson(request);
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
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/duration") {
    const body = await readJson(request);
    const durationTicks = Number(body.durationTicks);
    if (!Number.isInteger(durationTicks) || durationTicks < 5 || durationTicks > MAX_TIMELINE_TICKS) {
      throw fail("A cena precisa durar entre 0,04 e 30 segundos.");
    }
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const timeline = manifest.timeline;
      if (!timeline) throw fail("O projeto ainda não tem uma timeline.");
      const frameTicks = 120 / timeline.fps;
      if (durationTicks % frameTicks !== 0) throw fail(`A duração precisa ser múltipla de ${frameTicks} ticks para o frame rate atual.`);
      const scene = timeline.scenes.find((item) => item.id === body.sceneId);
      if (!scene) throw fail("A cena não foi encontrada.", 404);
      const totalTicks = timeline.scenes.reduce((total, item) => total + item.durationTicks, 0);
      if (totalTicks - scene.durationTicks + durationTicks > MAX_TIMELINE_TICKS) {
        throw fail("A duração total do vídeo não pode passar de 30 segundos.");
      }
      scene.durationTicks = durationTicks;
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/timeline/scene/transition") {
    const body = await readJson(request);
    const kind = body.kind;
    const durationTicks = Number(body.durationTicks ?? 0);
    if (!["cut", "fade"].includes(String(kind)) || !Number.isInteger(durationTicks) || durationTicks < 0 || durationTicks > MAX_TIMELINE_TICKS) {
      throw fail("A transição ou duração informada é inválida.");
    }
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const timeline = manifest.timeline;
      const scene = timeline?.scenes.find((item) => item.id === body.sceneId);
      if (!timeline || !scene) throw fail("A cena não existe neste projeto.", 404);
      const frameTicks = 120 / timeline.fps;
      if (kind === "cut" && durationTicks !== 0) throw fail("Um corte não tem duração.");
      if (kind === "fade" && (durationTicks < frameTicks || durationTicks % frameTicks !== 0 || durationTicks > scene.durationTicks / 2)) {
        throw fail("O fade precisa durar ao menos um quadro e no máximo metade da cena.");
      }
      scene.transitionOut = { kind: kind as "cut" | "fade", durationTicks };
      return { changes: [] };
    });
    sendJson(response, result);
    return true;
  }

  return false;
}
