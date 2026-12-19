import type { AnimationFrame, PixelAsset, ProjectSummary, VideoScene, VideoTimeline } from "../core/types.js";
import { frameAtTick } from "../core/animation.js";
import { sceneOpacity } from "../core/scene-transition.js";

interface ExportVideoOptions {
  project: ProjectSummary;
  asset: PixelAsset;
  frames: AnimationFrame[];
  scenes: VideoScene[];
  timeline: VideoTimeline;
  onProgress: (message: string) => void;
}

function supportedVideoType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return ["video/webm;codecs=vp8", "video/webm", "video/mp4"]
    .find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

function animationScene(asset: PixelAsset, frames: AnimationFrame[]): VideoScene {
  return {
    id: "animation-preview",
    durationTicks: frames.reduce((total, frame) => total + frame.durationTicks, 0),
    layers: [{ assetId: asset.id, x: 0, y: 0, scale: 1, playback: asset.playbackMode ?? "loop" }],
    transitionOut: { kind: "cut", durationTicks: 0 },
  };
}

function safeFileName(name: string): string {
  return name.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "framefolk-video";
}

export async function exportProjectVideo({
  project,
  asset,
  frames,
  scenes,
  timeline,
  onProgress,
}: ExportVideoOptions): Promise<string> {
  const mimeType = supportedVideoType();
  if (!mimeType) throw new Error("Este navegador não tem um formato de vídeo compatível. A sprite sheet continua disponível.");

  const videoScenes = scenes.length > 0 ? scenes : [animationScene(asset, frames)];
  const totalTicks = videoScenes.reduce((total, scene) => total + scene.durationTicks, 0);
  if (totalTicks > 120 * 30) throw new Error("O vídeo excede o limite inicial de 30 segundos para exportação.");

  const outputScale = Math.max(
    1,
    Math.min(timeline.outputScale, 4, Math.floor(1280 / Math.max(project.canvas.width, project.canvas.height))),
  );
  const canvas = document.createElement("canvas");
  canvas.width = project.canvas.width * outputScale;
  canvas.height = project.canvas.height * outputScale;
  const context = canvas.getContext("2d");
  if (!context || typeof canvas.captureStream !== "function") {
    throw new Error("Este navegador não consegue capturar o canvas para exportar vídeo.");
  }

  const drawingContext = context;
  drawingContext.imageSmoothingEnabled = false;
  const ticksPerVideoFrame = 120 / timeline.fps;
  const chunks: BlobPart[] = [];
  const imageCache = new Map<string, { image: HTMLImageElement; url: string }>();
  const imageUrls: string[] = [];
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;

  async function imageForLayer(assetId: string, tick: number, playback: "loop" | "once" | "holdLast" | "pingPong" | "pingPongReverse") {
    const layerAsset = project.assets.find((item) => item.id === assetId);
    if (!layerAsset) throw new Error("Uma cena aponta para um asset que não existe.");
    const selectedFrame = frameAtTick(layerAsset.frames, tick, playback === "holdLast" ? "once" : playback);
    const cyclePhase = (layerAsset.paletteCycles ?? []).map((cycle) => Math.floor(tick / cycle.stepTicks) % cycle.colors.length).join("-");

    const cacheKey = `${assetId}:${selectedFrame.id}:${cyclePhase}`;
    const cached = imageCache.get(cacheKey);
    if (cached) return { image: cached.image, asset: layerAsset };

    const response = await fetch(`/api/frame.png?projectId=${encodeURIComponent(project.id)}&assetId=${encodeURIComponent(assetId)}&frameId=${encodeURIComponent(selectedFrame.id)}&tick=${tick}&revision=${project.revision}`);
    if (!response.ok) throw new Error("Não foi possível carregar uma imagem da timeline.");
    const imageUrl = URL.createObjectURL(await response.blob());
    const image = new Image();
    image.src = imageUrl;
    await image.decode();
    imageUrls.push(imageUrl);
    imageCache.set(cacheKey, { image, url: imageUrl });
    if (imageCache.size > 128) {
      const oldest = imageCache.keys().next().value;
      if (oldest) {
        const removed = imageCache.get(oldest);
        if (removed) URL.revokeObjectURL(removed.url);
        imageCache.delete(oldest);
      }
    }
    return { image, asset: layerAsset };
  }

  async function drawScene(scene: VideoScene, tick: number, opacity: number): Promise<void> {
    drawingContext.globalAlpha = 1;
    drawingContext.fillStyle = "#000000";
    drawingContext.fillRect(0, 0, canvas.width, canvas.height);
    drawingContext.globalAlpha = opacity;
    drawingContext.fillStyle = project.canvas.background;
    drawingContext.fillRect(0, 0, canvas.width, canvas.height);
    drawingContext.imageSmoothingEnabled = false;
    for (const layer of scene.layers) {
      const { image, asset: layerAsset } = await imageForLayer(layer.assetId, tick, layer.playback);
      drawingContext.drawImage(
        image,
        layer.x * outputScale,
        layer.y * outputScale,
        layerAsset.width * layer.scale * outputScale,
        layerAsset.height * layer.scale * outputScale,
      );
    }
    drawingContext.globalAlpha = 1;
  }

  try {
    await drawScene(videoScenes[0], 0, 1);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    stream = canvas.captureStream(timeline.fps);
    const activeRecorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    recorder = activeRecorder;
    const recordingFinished = new Promise<Blob>((resolve, reject) => {
      activeRecorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      activeRecorder.addEventListener("stop", () => {
        resolve(new Blob(chunks, { type: activeRecorder.mimeType || mimeType }));
      }, { once: true });
      activeRecorder.addEventListener("error", (event) => {
        reject(new Error((event as ErrorEvent).message || "O navegador falhou ao gravar o vídeo."));
      }, { once: true });
    });
    activeRecorder.start();
    let frameNumber = 0;

    for (let sceneIndex = 0; sceneIndex < videoScenes.length; sceneIndex += 1) {
      const scene = videoScenes[sceneIndex];
      const frameCount = Math.max(1, Math.ceil(scene.durationTicks / ticksPerVideoFrame));
      const fadeInTicks = sceneIndex > 0 && videoScenes[sceneIndex - 1].transitionOut.kind === "fade"
        ? videoScenes[sceneIndex - 1].transitionOut.durationTicks : 0;
      const fadeOutTicks = scene.transitionOut.kind === "fade" ? scene.transitionOut.durationTicks : 0;
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
        frameNumber += 1;
        onProgress(`Cena ${sceneIndex + 1}/${videoScenes.length} · frame ${frameNumber}`);
        const localTick = frameIndex * ticksPerVideoFrame;
        await drawScene(scene, localTick, sceneOpacity(localTick, scene.durationTicks, ticksPerVideoFrame, fadeInTicks, fadeOutTicks));
        await new Promise((resolve) => window.setTimeout(resolve, 1000 / timeline.fps));
      }
    }

    activeRecorder.stop();
    const video = await recordingFinished;
    if (video.size === 0) throw new Error("O navegador gerou um vídeo vazio. Tente exportar novamente.");

    const extension = video.type.includes("mp4") ? "mp4" : "webm";
    const downloadUrl = URL.createObjectURL(video);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `${safeFileName(project.name)}.${extension}`;
    link.click();
    URL.revokeObjectURL(downloadUrl);
    return extension;
  } catch (issue) {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    throw issue;
  } finally {
    imageUrls.forEach((imageUrl) => URL.revokeObjectURL(imageUrl));
    stream?.getTracks().forEach((track) => track.stop());
  }
}
