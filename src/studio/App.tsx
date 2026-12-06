import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { DrawPixel, PixelAsset, ProjectSummary, VideoScene } from "../core/types.js";

interface ProjectListItem {
  id: string;
  name: string;
  revision: number;
}

interface ApiResponse {
  project?: ProjectSummary;
  projects?: ProjectListItem[];
  activeProjectId?: string | null;
  selectedFrameId?: string;
  changedPixels?: number;
  error?: string;
}

async function api<T extends ApiResponse>(route: string, options?: RequestInit): Promise<T> {
  const response = await fetch(route, {
    ...options,
    headers: { "content-type": "application/json", ...options?.headers },
  });
  const data = await response.json() as T;
  if (!response.ok) throw new Error(data.error ?? `Falha ao acessar Framefolk (${response.status}).`);
  return data;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function App() {
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [color, setColor] = useState("#f2e6c8");
  const [eraser, setEraser] = useState(false);
  const [zoom, setZoom] = useState(10);
  const [playing, setPlaying] = useState(false);
  const [panel, setPanel] = useState<"sprite" | "video">("sprite");
  const [sceneAssetId, setSceneAssetId] = useState("");
  const [busy, setBusy] = useState(false);
  const [videoProgress, setVideoProgress] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeRef = useRef<Map<string, DrawPixel>>(new Map());
  const projectRef = useRef<ProjectSummary | null>(null);
  const frameRef = useRef("");

  const asset = project?.assets.find((item) => item.kind === "animation") ?? null;
  const frames = asset?.frames ?? [];
  const selectedFrame = frames.find((frame) => frame.id === selectedFrameId) ?? frames[0] ?? null;
  const timeline = project?.timeline ?? { fps: 24 as const, outputScale: 4, scenes: [], soundtrack: null };
  const scenes = timeline.scenes;

  const refreshProject = useCallback(async () => {
    const [projectResult, listResult] = await Promise.all([
      api<{ project: ProjectSummary }>("/api/project"),
      api<{ projects: ProjectListItem[] }>("/api/projects"),
    ]);
    setProject(projectResult.project);
    projectRef.current = projectResult.project;
    setProjects(listResult.projects);
    setSelectedFrameId((current) => projectResult.project.assets[0]?.frames.some((frame) => frame.id === current)
      ? current
      : projectResult.project.assets[0]?.frames[0]?.id ?? "");
  }, []);

  useEffect(() => {
    refreshProject().catch((issue: Error) => setError(issue.message));
  }, [refreshProject]);

  useEffect(() => {
    if (!project || !selectedFrame) return;
    const nextUrl = `/api/frame.png?frameId=${encodeURIComponent(selectedFrame.id)}&revision=${project.revision}`;
    let active = true;
    fetch(nextUrl).then((response) => {
      if (!response.ok) throw new Error("Não foi possível carregar o frame.");
      return response.blob();
    }).then((blob) => {
      if (active) setImageUrl(URL.createObjectURL(blob));
    }).catch((issue: Error) => setError(issue.message));
    return () => { active = false; };
  }, [project?.id, project?.revision, selectedFrame?.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !project || !imageUrl) return;
    const image = new Image();
    image.onload = () => {
      canvas.width = project.canvas.width;
      canvas.height = project.canvas.height;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
    };
    image.src = imageUrl;
    return () => URL.revokeObjectURL(imageUrl);
  }, [imageUrl, project?.canvas.height, project?.canvas.width]);

  useEffect(() => {
    projectRef.current = project;
    frameRef.current = selectedFrame?.id ?? "";
    if (project && !project.assets.some((item) => item.id === sceneAssetId)) {
      setSceneAssetId(project.assets[0]?.id ?? "");
    }
  }, [project, selectedFrame?.id]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const frame = selectedFrame;
    const timeout = window.setTimeout(() => {
      const index = frames.findIndex((item) => item.id === frame?.id);
      setSelectedFrameId(frames[(index + 1) % frames.length].id);
    }, Math.max(50, ((frame?.durationTicks ?? 10) * 1000) / 120));
    return () => window.clearTimeout(timeout);
  }, [playing, frames, selectedFrame]);

  const showError = (issue: unknown) => {
    setError(issue instanceof Error ? issue.message : "Algo deu errado.");
    window.setTimeout(() => setError(""), 5000);
  };

  const pixelAt = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    const currentProject = projectRef.current;
    if (!currentProject) return null;
    return {
      x: Math.floor(((event.clientX - bounds.left) / bounds.width) * currentProject.canvas.width),
      y: Math.floor(((event.clientY - bounds.top) / bounds.height) * currentProject.canvas.height),
    };
  };

  const paintPoint = (x: number, y: number) => {
    const currentProject = projectRef.current;
    const canvas = canvasRef.current;
    if (!currentProject || !canvas || x < 0 || y < 0 || x >= currentProject.canvas.width || y >= currentProject.canvas.height) return;
    const drawColor = eraser ? "transparent" : color;
    const key = `${x},${y}`;
    strokeRef.current.set(key, { x, y, color: drawColor });
    const context = canvas.getContext("2d");
    if (!context) return;
    if (drawColor === "transparent") context.clearRect(x, y, 1, 1);
    else {
      context.fillStyle = drawColor;
      context.fillRect(x, y, 1, 1);
    }
  };

  const paintLine = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const dx = Math.abs(to.x - from.x);
    const dy = Math.abs(to.y - from.y);
    const sx = from.x < to.x ? 1 : -1;
    const sy = from.y < to.y ? 1 : -1;
    let errorValue = dx - dy;
    let x = from.x;
    let y = from.y;
    while (true) {
      paintPoint(x, y);
      if (x === to.x && y === to.y) break;
      const twiceError = 2 * errorValue;
      if (twiceError > -dy) { errorValue -= dy; x += sx; }
      if (twiceError < dx) { errorValue += dx; y += sy; }
    }
  };

  const finishStroke = async () => {
    drawingRef.current = false;
    lastPointRef.current = null;
    const pixels = [...strokeRef.current.values()];
    strokeRef.current.clear();
    const currentProject = projectRef.current;
    const currentFrameId = frameRef.current;
    if (!pixels.length || !currentProject || !currentFrameId) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ project: ProjectSummary; changedPixels: number }>("/api/draw", {
        method: "POST",
        body: JSON.stringify({
          projectId: currentProject.id,
          frameId: currentFrameId,
          baseRevision: currentProject.revision,
          pixels,
        }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setMessage(`${result.changedPixels} pixel${result.changedPixels === 1 ? "" : "s"} salvo${result.changedPixels === 1 ? "" : "s"}`);
      window.setTimeout(() => setMessage(""), 1800);
    } catch (issue) {
      showError(issue);
      await refreshProject();
    } finally {
      setBusy(false);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const point = pixelAt(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    lastPointRef.current = point;
    strokeRef.current.clear();
    paintPoint(point.x, point.y);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const point = pixelAt(event);
    const last = lastPointRef.current;
    if (!point || !last) return;
    paintLine(last, point);
    lastPointRef.current = point;
  };

  const createProject = async () => {
    const name = window.prompt("Nome do projeto", "Untitled sprite");
    if (name === null) return;
    const size = window.prompt("Tamanho do canvas quadrado (8–512)", "32");
    if (size === null) return;
    const dimension = Number(size);
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>("/api/project/new", {
        method: "POST",
        body: JSON.stringify({ name, width: dimension, height: dimension }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setSelectedFrameId(result.project.assets[0].frames[0].id);
      await refreshProject();
    } catch (issue) {
      showError(issue);
    } finally {
      setBusy(false);
    }
  };

  const importPng = async (file?: File) => {
    if (!file) return;
    if (!file.type.includes("png")) { showError(new Error("Importe um arquivo PNG.")); return; }
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>("/api/project/import", {
        method: "POST",
        body: JSON.stringify({ name: file.name, pngBase64: toBase64(await file.arrayBuffer()) }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setSelectedFrameId(result.project.assets[0].frames[0].id);
      await refreshProject();
      setMessage("PNG importado como um novo projeto");
    } catch (issue) {
      showError(issue);
    } finally {
      setBusy(false);
    }
  };

  const addAsset = async (file?: File) => {
    if (!file || !project) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary; assetId: string }>("/api/asset/import", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, name: file.name, pngBase64: toBase64(await file.arrayBuffer()) }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setSceneAssetId(result.assetId);
      setMessage("Arte adicionada ao projeto");
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const changeProject = async (projectId: string) => {
    if (!projectId || projectId === project?.id) return;
    try {
      const result = await api<{ project: ProjectSummary }>("/api/project/open", {
        method: "POST",
        body: JSON.stringify({ projectId }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setSelectedFrameId(result.project.assets[0]?.frames[0]?.id ?? "");
    } catch (issue) { showError(issue); }
  };

  const undo = async () => {
    if (!project) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>("/api/undo", { method: "POST", body: JSON.stringify({ projectId: project.id, baseRevision: project.revision }) });
      setProject(result.project);
      projectRef.current = result.project;
      setMessage("Última alteração desfeita");
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const addFrame = async () => {
    if (!project || !selectedFrame) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary; selectedFrameId: string }>("/api/frame/add", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, frameId: selectedFrame.id, baseRevision: project.revision }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setSelectedFrameId(result.selectedFrameId);
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const deleteFrame = async () => {
    if (!project || !selectedFrame) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary; selectedFrameId: string }>("/api/frame/delete", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, frameId: selectedFrame.id, baseRevision: project.revision }),
      });
      setProject(result.project);
      projectRef.current = result.project;
      setSelectedFrameId(result.selectedFrameId);
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const setDuration = async (durationTicks: number) => {
    if (!project || !selectedFrame || !Number.isInteger(durationTicks)) return;
    try {
      const result = await api<{ project: ProjectSummary }>("/api/frame/duration", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, frameId: selectedFrame.id, baseRevision: project.revision, durationTicks }),
      });
      setProject(result.project);
      projectRef.current = result.project;
    } catch (issue) { showError(issue); }
  };

  const addScene = async () => {
    if (!project || !sceneAssetId) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>("/api/timeline/scene/add", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, assetId: sceneAssetId, durationTicks: 240 }),
      });
      setProject(result.project);
      projectRef.current = result.project;
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const removeScene = async (sceneId: string) => {
    if (!project) return;
    try {
      const result = await api<{ project: ProjectSummary }>("/api/timeline/scene/delete", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, sceneId }),
      });
      setProject(result.project);
      projectRef.current = result.project;
    } catch (issue) { showError(issue); }
  };

  const moveScene = async (sceneId: string, direction: -1 | 1) => {
    if (!project) return;
    try {
      const result = await api<{ project: ProjectSummary }>("/api/timeline/scene/move", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, sceneId, direction }),
      });
      setProject(result.project);
      projectRef.current = result.project;
    } catch (issue) { showError(issue); }
  };

  const setSceneDuration = async (sceneId: string, durationTicks: number) => {
    if (!project || !Number.isInteger(durationTicks)) return;
    try {
      const result = await api<{ project: ProjectSummary }>("/api/timeline/scene/duration", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, sceneId, durationTicks }),
      });
      setProject(result.project);
      projectRef.current = result.project;
    } catch (issue) { showError(issue); }
  };

  const videoDuration = scenes.reduce((sum, scene) => sum + scene.durationTicks, 0) / 120;

  const exportVideo = async () => {
    if (!project || !asset || frames.length === 0) return;
    if (typeof MediaRecorder === "undefined") {
      showError(new Error("Este navegador não oferece exportação de vídeo. Exporte a sprite sheet como alternativa."));
      return;
    }
    const fallbackScene: VideoScene = {
      id: "animation-preview",
      durationTicks: frames.reduce((sum, frame) => sum + frame.durationTicks, 0),
      layers: [{ assetId: asset.id, x: 0, y: 0, scale: 1, playback: "loop" }],
      transitionOut: { kind: "cut", durationTicks: 0 },
    };
    const videoScenes = scenes.length > 0 ? scenes : [fallbackScene];
    const totalTicks = videoScenes.reduce((sum, scene) => sum + scene.durationTicks, 0);
    if (totalTicks > 120 * 30) {
      showError(new Error("O vídeo excede o limite inicial de 30 segundos para exportação."));
      return;
    }
    const candidates = ["video/webm;codecs=vp8", "video/webm", "video/mp4"];
    const mimeType = candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mimeType) {
      showError(new Error("Este navegador não tem um formato de vídeo compatível. A sprite sheet continua disponível."));
      return;
    }

    setBusy(true);
    setVideoProgress("Preparando vídeo…");
    setError("");
    const outputCanvas = document.createElement("canvas");
    const outputScale = Math.max(1, Math.min(timeline.outputScale, 4, Math.floor(1280 / Math.max(project.canvas.width, project.canvas.height))));
    outputCanvas.width = project.canvas.width * outputScale;
    outputCanvas.height = project.canvas.height * outputScale;
    const context = outputCanvas.getContext("2d");
    if (!context || typeof outputCanvas.captureStream !== "function") {
      setBusy(false);
      setVideoProgress("");
      showError(new Error("Este navegador não consegue capturar o canvas para exportar vídeo."));
      return;
    }

    context.imageSmoothingEnabled = false;
    const fps = timeline.fps;
    const ticksPerVideoFrame = 120 / fps;
    const stream = outputCanvas.captureStream(fps);
    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    } catch (issue) {
      stream.getTracks().forEach((track) => track.stop());
      setBusy(false);
      setVideoProgress("");
      showError(issue);
      return;
    }

    const finished = new Promise<Blob>((resolve, reject) => {
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder.addEventListener("stop", () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType })), { once: true });
      recorder.addEventListener("error", (event) => reject(new Error((event as ErrorEvent).message || "O navegador falhou ao gravar o vídeo.")), { once: true });
    });

    const imageCache = new Map<string, HTMLImageElement>();
    const imageUrls: string[] = [];
    const imageForLayer = async (assetId: string, tick: number, playback: "loop" | "once" | "holdLast") => {
      const layerAsset = project.assets.find((item) => item.id === assetId);
      if (!layerAsset) throw new Error("Uma cena aponta para um asset que não existe.");
      const totalAssetTicks = layerAsset.frames.reduce((sum, frame) => sum + frame.durationTicks, 0);
      const assetTick = playback === "loop" ? tick % totalAssetTicks : Math.min(tick, totalAssetTicks - 1);
      let elapsed = 0;
      const selected = layerAsset.frames.find((frame) => {
        elapsed += frame.durationTicks;
        return assetTick < elapsed;
      }) ?? layerAsset.frames[layerAsset.frames.length - 1];
      const cacheKey = `${assetId}:${selected.id}`;
      const cached = imageCache.get(cacheKey);
      if (cached) return { image: cached, asset: layerAsset };
      const response = await fetch(`/api/frame.png?assetId=${encodeURIComponent(assetId)}&frameId=${encodeURIComponent(selected.id)}&revision=${project.revision}`);
      if (!response.ok) throw new Error("Não foi possível carregar uma imagem da timeline.");
      const objectUrl = URL.createObjectURL(await response.blob());
      imageUrls.push(objectUrl);
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      imageCache.set(cacheKey, image);
      return { image, asset: layerAsset };
    };

    const drawScene = async (scene: VideoScene, tick: number) => {
      context.fillStyle = project.canvas.background;
      context.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
      context.imageSmoothingEnabled = false;
      for (const layer of scene.layers) {
        const { image, asset: layerAsset } = await imageForLayer(layer.assetId, tick, layer.playback);
        context.drawImage(
          image,
          layer.x * outputScale,
          layer.y * outputScale,
          layerAsset.width * layer.scale * outputScale,
          layerAsset.height * layer.scale * outputScale,
        );
      }
    };

    try {
      await drawScene(videoScenes[0], 0);
      recorder.start();
      let globalFrame = 0;
      for (let sceneIndex = 0; sceneIndex < videoScenes.length; sceneIndex += 1) {
        const scene = videoScenes[sceneIndex];
        const sceneFrameCount = Math.max(1, Math.ceil(scene.durationTicks / ticksPerVideoFrame));
        for (let frameIndex = 0; frameIndex < sceneFrameCount; frameIndex += 1) {
          setVideoProgress(`Cena ${sceneIndex + 1}/${videoScenes.length} · frame ${globalFrame + 1}`);
          await drawScene(scene, frameIndex * ticksPerVideoFrame);
          await new Promise((resolve) => window.setTimeout(resolve, 1000 / fps));
          globalFrame += 1;
        }
      }
      recorder.stop();
      const video = await finished;
      if (video.size === 0) throw new Error("O navegador gerou um vídeo vazio. Tente exportar novamente.");
      const extension = video.type.includes("mp4") ? "mp4" : "webm";
      const downloadUrl = URL.createObjectURL(video);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `${project.name.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "framefolk-video"}.${extension}`;
      link.click();
      URL.revokeObjectURL(downloadUrl);
      setMessage(`Vídeo exportado em ${extension.toUpperCase()}`);
      window.setTimeout(() => setMessage(""), 2500);
    } catch (issue) {
      if (recorder.state !== "inactive") recorder.stop();
      showError(issue);
    } finally {
      imageUrls.forEach((url) => URL.revokeObjectURL(url));
      stream.getTracks().forEach((track) => track.stop());
      setBusy(false);
      setVideoProgress("");
    }
  };

  const exportCurrentFrame = () => {
    if (!selectedFrame) return;
    window.location.href = `/api/export/frame.png?frameId=${encodeURIComponent(selectedFrame.id)}`;
  };

  if (!project || !asset || !selectedFrame) {
    return <main className="loading"><span className="brand-mark">F</span><p>Preparando seu espaço de pixel art…</p></main>;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Framefolk início"><span className="brand-mark">F</span><span>framefolk</span></a>
        <div className="project-heading">
          <span className="eyebrow">PROJETO LOCAL</span>
          <select value={project.id} onChange={(event) => changeProject(event.target.value)} aria-label="Projeto aberto">
            {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
        <div className="top-actions">
          <span className="save-state"><span className="save-dot" />{busy ? "Salvando" : "Salvo localmente"}</span>
          <button className="button button-subtle" onClick={createProject} disabled={busy}>Novo</button>
          <label className="button button-primary file-button">
            Importar PNG
            <input type="file" accept="image/png,.png" onChange={(event) => importPng(event.target.files?.[0])} />
          </label>
        </div>
      </header>

      <div className="workspace">
        <aside className="tool-rail" aria-label="Ferramentas">
          <button className="tool-button selected" title="Lápis" aria-label="Lápis">✎</button>
          <button className={`tool-button ${eraser ? "selected" : ""}`} title="Borracha" aria-label="Borracha" onClick={() => setEraser((value) => !value)}>◩</button>
          <div className="rail-divider" />
          <label className="color-control" title="Cor do lápis">
            <input type="color" value={color} onChange={(event) => { setColor(event.target.value); setEraser(false); }} aria-label="Cor do lápis" />
            <span>Cor</span>
          </label>
          <button className="tool-button" title="Desfazer" aria-label="Desfazer" onClick={undo} disabled={busy}>↶</button>
          <div className="rail-spacer" />
          <span className="tool-hint">1 px</span>
        </aside>

        <section className="canvas-workspace">
          <div className="canvas-toolbar">
            <div className="asset-title"><span className="asset-icon">▧</span><div><strong>{asset.name}</strong><span>{asset.width} × {asset.height} px</span></div></div>
            <div className="canvas-controls">
              <button className="icon-control" onClick={undo} disabled={busy} aria-label="Desfazer última alteração" title="Desfazer">↶</button>
              <span className="toolbar-divider" />
              <button className="icon-control" onClick={() => setZoom((value) => Math.max(2, value - 2))} aria-label="Diminuir zoom">−</button>
              <span className="zoom-label">{zoom}×</span>
              <button className="icon-control" onClick={() => setZoom((value) => Math.min(20, value + 2))} aria-label="Aumentar zoom">+</button>
              <button className="button button-subtle export-button" onClick={exportCurrentFrame}>Exportar PNG</button>
            </div>
          </div>

          <div className="canvas-stage">
            <div className="canvas-mat">
              <div className="canvas-frame" style={{ width: project.canvas.width * zoom, height: project.canvas.height * zoom }}>
                <canvas
                  ref={canvasRef}
                  className="pixel-canvas"
                  style={{ width: project.canvas.width * zoom, height: project.canvas.height * zoom, touchAction: "none" }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                  aria-label="Canvas de pixel art"
                />
              </div>
            </div>
          </div>

          <footer className="canvas-status"><span>{project.canvas.width} × {project.canvas.height} px</span><span>Zoom {zoom}×</span><span>Revisão {project.revision}</span></footer>
        </section>

        <aside className="inspector">
          <div className="panel-tabs">
            <button className={panel === "sprite" ? "active" : ""} onClick={() => setPanel("sprite")}>Sprite</button>
            <button className={panel === "video" ? "active" : ""} onClick={() => setPanel("video")}>Vídeo</button>
          </div>
          {panel === "sprite" ? <>
            <div className="panel-heading"><span className="eyebrow">ANIMAÇÃO</span><span className="frame-count">{frames.length} frame{frames.length === 1 ? "" : "s"}</span></div>
            <div className="playback-row">
              <button className="play-button" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pausar animação" : "Reproduzir animação"}>{playing ? "Ⅱ" : "▶"}</button>
              <div className="frame-position"><strong>{String(frames.findIndex((frame) => frame.id === selectedFrame.id) + 1).padStart(2, "0")}</strong><span>/ {String(frames.length).padStart(2, "0")}</span></div>
              <button className="icon-control" onClick={addFrame} disabled={busy || frames.length >= 120} title="Duplicar frame">＋</button>
              <button className="icon-control danger-control" onClick={deleteFrame} disabled={busy || frames.length <= 1} title="Excluir frame">⌫</button>
            </div>
            <div className="frame-strip">
              {frames.map((frame, index) => (
                <button key={frame.id} className={`frame-card ${frame.id === selectedFrame.id ? "active" : ""}`} onClick={() => setSelectedFrameId(frame.id)}>
                  <span className="frame-number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="thumbnail-mat"><img src={`/api/frame.png?assetId=${encodeURIComponent(asset.id)}&frameId=${encodeURIComponent(frame.id)}&revision=${project.revision}`} alt={`Frame ${index + 1}`} /></span>
                  <span className="frame-duration">{(frame.durationTicks / 120).toFixed(2)} s</span>
                </button>
              ))}
            </div>
            <div className="inspector-section">
              <label className="field-label" htmlFor="duration">Duração do frame <span>em segundos</span></label>
              <div className="duration-input"><input key={`${selectedFrame.id}-${project.revision}`} id="duration" type="number" min="0.01" max="10" step="0.01" defaultValue={(selectedFrame.durationTicks / 120).toFixed(2)} onBlur={(event) => setDuration(Math.max(1, Math.round(Number(event.target.value) * 120)))} /><span>s</span></div>
            </div>
            <div className="inspector-section export-section">
              <span className="field-label">Exportar animação</span>
              <a className="export-link" href="/api/export/sprite-sheet.png">Sprite sheet <span>↗</span></a>
              <a className="export-link" href="/api/export/sprite-sheet.json">Metadados JSON <span>↗</span></a>
            </div>
            <div className="inspector-note"><span className="note-icon">i</span><p>O projeto fica salvo localmente. Cada traço pode ser desfeito; os frames continuam editáveis.</p></div>
          </> : <>
            <div className="panel-heading"><span className="eyebrow">SEQUÊNCIA DE CENAS</span><span className="frame-count">{scenes.length} / 20</span></div>
            <p className="panel-description">Monte um vídeo curto com sprites e animações do projeto. Cada cena pode mostrar um asset.</p>
            <div className="scene-add-row">
              <select value={sceneAssetId} onChange={(event) => setSceneAssetId(event.target.value)} aria-label="Asset para nova cena">
                {project.assets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <button className="button button-primary" onClick={addScene} disabled={busy || !sceneAssetId || scenes.length >= 20}>Adicionar cena</button>
            </div>
            <label className="button button-subtle add-art-button">
              Adicionar arte PNG ao projeto
              <input type="file" accept="image/png,.png" onChange={(event) => addAsset(event.target.files?.[0])} />
            </label>
            <div className="scene-list">
              {scenes.map((scene, index) => {
                const layerAsset = project.assets.find((item) => item.id === scene.layers[0]?.assetId);
                return <article className="scene-card" key={scene.id}>
                  <div className="scene-card-top"><span className="scene-index">{String(index + 1).padStart(2, "0")}</span><strong>{layerAsset?.name ?? "Asset ausente"}</strong><div className="scene-actions"><button onClick={() => moveScene(scene.id, -1)} disabled={index === 0} title="Mover para cima">↑</button><button onClick={() => moveScene(scene.id, 1)} disabled={index === scenes.length - 1} title="Mover para baixo">↓</button><button className="danger-control" onClick={() => removeScene(scene.id)} title="Remover cena">×</button></div></div>
                  <div className="scene-card-bottom"><span>Duração</span><div className="duration-input"><input key={`${scene.id}-${project.revision}`} type="number" min="0.04" max="30" step="0.04" defaultValue={(scene.durationTicks / 120).toFixed(2)} onBlur={(event) => setSceneDuration(scene.id, Math.max(5, Math.round(Number(event.target.value) * 120 / 5) * 5))} /><span>s</span></div></div>
                </article>;
              })}
              {scenes.length === 0 && <div className="empty-scenes"><span>▤</span><p>Adicione arte ou uma animação como primeira cena.</p></div>}
            </div>
            <div className="video-summary"><span>Duração estimada</span><strong>{videoDuration.toFixed(2)} s</strong></div>
            <button className="video-export-primary" onClick={exportVideo} disabled={busy || (scenes.length === 0 && frames.length === 0)}><span>{videoProgress || "Exportar vídeo"}</span><span>↗</span></button>
            <div className="inspector-note"><span className="note-icon">i</span><p>Vídeo sem trilha sonora nesta fatia. A animação original e as cenas continuam editáveis no projeto.</p></div>
          </>}
        </aside>
      </div>

      {(message || error) && <div className={`toast ${error ? "toast-error" : ""}`} role="status">{error || message}</div>}
    </main>
  );
}
