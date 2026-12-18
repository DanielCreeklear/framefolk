import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playbackFrames } from "../core/animation.js";
import type { AnimationTag, DrawPixel, PaletteCycle, PixelLayer, PlaybackMode, ProjectSummary, ReferenceRole, SceneLayer } from "../core/types.js";
import { AnimationPanel } from "./AnimationPanel.js";
import { api, pngFileToBase64 } from "./api.js";
import { exportProjectVideo } from "./exportVideo.js";
import { PixelCanvas } from "./PixelCanvas.js";
import { VideoPanel } from "./VideoPanel.js";
import type { ProjectListItem } from "./api.js";

export function App() {
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [selectedFrameId, setSelectedFrameId] = useState("");
  const [color, setColor] = useState("#f2e6c8");
  const [eraser, setEraser] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitToView, setFitToView] = useState(true);
  const canvasStageRef = useRef<HTMLDivElement>(null);
  const canvasMatRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [onionSkin, setOnionSkin] = useState(false);
  const [activeLayerId, setActiveLayerId] = useState("base");
  const [activeTagId, setActiveTagId] = useState("");
  const [animationTick, setAnimationTick] = useState(0);
  const [playbackPosition, setPlaybackPosition] = useState(0);
  const [panel, setPanel] = useState<"art" | "animation" | "video">("art");
  const [sceneAssetId, setSceneAssetId] = useState("");
  const [busy, setBusy] = useState(false);
  const [videoProgress, setVideoProgress] = useState("");
  const [review, setReview] = useState<{ warnings: string[]; duplicateAdjacentPairs: number[]; distinctFrames: number; frameCount: number; averageChangedPercent: number; loopSeamChangedPercent: number | null } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const asset = project?.assets.find((item) => item.id === selectedAssetId)
    ?? project?.assets.find((item) => item.kind === "animation")
    ?? project?.assets[0]
    ?? null;
  const frames = asset?.frames ?? [];
  const activeTag = asset?.tags?.find((tag) => tag.id === activeTagId);
  const playbackMode = activeTag?.playbackMode ?? asset?.playbackMode ?? "loop";
  const playbackRange = useMemo(() => {
    if (!activeTag) return frames;
    const start = frames.findIndex((frame) => frame.id === activeTag.fromFrameId);
    const end = frames.findIndex((frame) => frame.id === activeTag.toFrameId);
    return start >= 0 && end >= start ? frames.slice(start, end + 1) : frames;
  }, [activeTag, frames]);
  const playbackSequence = useMemo(() => playbackFrames(playbackRange, playbackMode), [playbackMode, playbackRange]);
  const playbackCycles = useRef(0);
  const selectedFrame = frames.find((frame) => frame.id === selectedFrameId) ?? frames[0] ?? null;
  const selectedPlaybackIndex = playbackSequence[playbackPosition]?.id === selectedFrame?.id
    ? playbackPosition
    : playbackSequence.findIndex((frame) => frame.id === selectedFrame?.id);
  const previousFrameId = selectedPlaybackIndex > 0
    ? playbackSequence[selectedPlaybackIndex - 1].id
    : playbackMode !== "once" && playbackSequence.length > 1 ? playbackSequence[playbackSequence.length - 1].id : undefined;
  const nextFrameId = selectedPlaybackIndex >= 0 && selectedPlaybackIndex < playbackSequence.length - 1
    ? playbackSequence[selectedPlaybackIndex + 1].id
    : playbackMode !== "once" && playbackSequence.length > 1 ? playbackSequence[0].id : undefined;
  const timeline = project?.timeline ?? { fps: 24 as const, outputScale: 4, scenes: [], soundtrack: null };
  const scenes = timeline.scenes;

  useEffect(() => {
    const stage = canvasStageRef.current;
    const mat = canvasMatRef.current;
    if (!stage || !mat || !fitToView || !asset) return;
    const assetWidth = asset.width;
    const assetHeight = asset.height;

    const fitCanvas = () => {
      const stageStyle = window.getComputedStyle(stage);
      const matStyle = window.getComputedStyle(mat);
      const stageWidthInsets = parseFloat(stageStyle.paddingLeft) + parseFloat(stageStyle.paddingRight);
      const stageHeightInsets = parseFloat(stageStyle.paddingTop) + parseFloat(stageStyle.paddingBottom);
      const matWidthInsets = parseFloat(matStyle.paddingLeft) + parseFloat(matStyle.paddingRight)
        + parseFloat(matStyle.borderLeftWidth) + parseFloat(matStyle.borderRightWidth);
      const matHeightInsets = parseFloat(matStyle.paddingTop) + parseFloat(matStyle.paddingBottom)
        + parseFloat(matStyle.borderTopWidth) + parseFloat(matStyle.borderBottomWidth);
      const availableWidth = stage.clientWidth - stageWidthInsets - matWidthInsets;
      const availableHeight = stage.clientHeight - stageHeightInsets - matHeightInsets;
      const scale = Math.floor(Math.min(availableWidth / assetWidth, availableHeight / assetHeight));
      setZoom(Math.max(1, Math.min(20, scale)));
    };

    fitCanvas();
    const observer = new ResizeObserver(fitCanvas);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [asset?.height, asset?.width, fitToView]);

  const refreshProject = useCallback(async () => {
    const [projectResult, listResult] = await Promise.all([
      api<{ project: ProjectSummary }>("/api/project"),
      api<{ projects: ProjectListItem[] }>("/api/projects"),
    ]);
    setProject(projectResult.project);
    setProjects(listResult.projects);
    setSelectedFrameId((current) => projectResult.project.assets[0]?.frames.some((frame) => frame.id === current)
      ? current
      : projectResult.project.assets[0]?.frames[0]?.id ?? "");
  }, []);

  useEffect(() => {
    refreshProject().catch((issue: Error) => setError(issue.message));
  }, [refreshProject]);

  useEffect(() => {
    if (project && !project.assets.some((item) => item.id === sceneAssetId && !item.referenceRole)) {
      setSceneAssetId(project.assets.find((item) => !item.referenceRole)?.id ?? "");
    }
  }, [project, sceneAssetId]);

  useEffect(() => {
    if (project && !project.assets.some((item) => item.id === selectedAssetId)) {
      setSelectedAssetId(project.assets.find((item) => item.kind === "animation")?.id ?? project.assets[0]?.id ?? "");
    }
  }, [project, selectedAssetId]);

  useEffect(() => {
    setPanel(asset && (asset.kind === "animation" || asset.frames.length > 1) ? "animation" : "art");
  }, [asset?.id]);

  useEffect(() => setReview(null), [asset?.id, project?.revision]);

  useEffect(() => {
    if (!playing || (frames.length < 2 && !asset?.paletteCycles?.length)) return;
    if (!playbackSequence.some((item) => item.id === selectedFrame?.id)) {
      setPlaybackPosition(0);
      setSelectedFrameId(playbackSequence[0]?.id ?? selectedFrame?.id ?? "");
      return;
    }
    const frame = selectedFrame;
    const timeout = window.setTimeout(() => {
      const index = playbackPosition;
      const atEnd = index >= playbackSequence.length - 1;
      const repeatLimit = activeTag?.repeatCount || (playbackMode === "once" ? 1 : 0);
      if (atEnd && repeatLimit > 0 && playbackCycles.current + 1 >= repeatLimit) { setPlaying(false); return; }
      if (atEnd) playbackCycles.current += 1;
      const nextFrame = playbackSequence[atEnd ? 0 : index + 1];
      if (nextFrame) {
        setAnimationTick((tick) => tick + (frame?.durationTicks ?? 10));
        setPlaybackPosition(atEnd ? 0 : index + 1);
        setSelectedFrameId(nextFrame.id);
      }
    }, Math.max(50, ((frame?.durationTicks ?? 10) * 1000) / 120));
    return () => window.clearTimeout(timeout);
  }, [activeTag, asset?.paletteCycles?.length, frames.length, playbackMode, playbackPosition, playbackSequence, playing, selectedFrame]);

  const showError = useCallback((issue: unknown) => {
    setError(issue instanceof Error ? issue.message : "Algo deu errado.");
    window.setTimeout(() => setError(""), 5000);
  }, []);

  const saveStroke = async (pixels: DrawPixel[], layerId: string) => {
    if (!pixels.length || !project || !selectedFrame || !asset) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ project: ProjectSummary; changedPixels: number }>("/api/draw", {
        method: "POST",
        body: JSON.stringify({
          projectId: project.id,
          assetId: asset.id,
          frameId: selectedFrame.id,
          ...(layerId !== "base" ? { layerId } : {}),
          baseRevision: project.revision,
          pixels,
        }),
      });
      setProject(result.project);
      setMessage(`${result.changedPixels} pixel${result.changedPixels === 1 ? "" : "s"} salvo${result.changedPixels === 1 ? "" : "s"}`);
      window.setTimeout(() => setMessage(""), 1800);
    } catch (issue) {
      showError(issue);
      await refreshProject();
    } finally {
      setBusy(false);
    }
  };

  const mutateCurrentAsset = useCallback(async (
    route: string,
    values: Record<string, unknown>,
    afterUpdate?: (result: Record<string, unknown>) => void,
  ) => {
    if (!project || !asset || !selectedFrame) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary } & Record<string, unknown>>(route, {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, assetId: asset.id, frameId: selectedFrame.id, baseRevision: project.revision, ...values }),
      });
      setProject(result.project);
      afterUpdate?.(result);
      return result;
    } catch (issue) {
      showError(issue);
      await refreshProject();
      return undefined;
    } finally { setBusy(false); }
  }, [asset, project, refreshProject, selectedFrame, showError]);

  const addLayer = () => void mutateCurrentAsset("/api/layer/add", { name: `Layer ${(asset?.layers?.length ?? 0) + 1}` }, (result) => setActiveLayerId(String(result.layerId)));
  const updateLayer = (layerId: string, changes: Partial<PixelLayer>) => void mutateCurrentAsset("/api/layer/update", { layerId, ...changes });
  const moveLayer = (layerId: string, direction: -1 | 1) => void mutateCurrentAsset("/api/layer/move", { layerId, direction });
  const deleteLayer = (layerId: string) => void mutateCurrentAsset("/api/layer/delete", { layerId }, (result) => setActiveLayerId(String(result.selectedLayerId)));
  const setKeyPose = (frameId: string, keyPose: boolean) => void mutateCurrentAsset("/api/frame/key-pose", { frameId, keyPose });
  const setPlaybackMode = (mode: PlaybackMode) => void mutateCurrentAsset("/api/animation/settings", { playbackMode: mode });
  const addTag = (tag: Omit<AnimationTag, "id">) => void mutateCurrentAsset("/api/animation/tag/add", { ...tag, frameId: tag.fromFrameId });
  const deleteTag = (tagId: string) => void mutateCurrentAsset("/api/animation/tag/delete", { tagId });
  const addColorCycle = (cycle: Omit<PaletteCycle, "id">) => void mutateCurrentAsset("/api/palette-cycle/add", cycle);
  const deleteColorCycle = (cycleId: string) => void mutateCurrentAsset("/api/palette-cycle/delete", { cycleId });

  useEffect(() => {
    const validLayer = asset?.layers?.some((layer) => layer.id === activeLayerId);
    if (!validLayer && asset?.layers?.length) setActiveLayerId(asset.layers[0].id);
    else if (!asset?.layers?.length) setActiveLayerId("base");
    if (asset && activeTagId && !asset.tags?.some((tag) => tag.id === activeTagId)) setActiveTagId("");
  }, [activeLayerId, activeTagId, asset]);

  useEffect(() => {
    if (!frames.some((frame) => frame.id === selectedFrameId) && playbackSequence[0]) {
      setPlaybackPosition(0);
      setSelectedFrameId(playbackSequence[0].id);
    }
    else if (playbackPosition >= playbackSequence.length && playbackSequence.length > 0) {
      setPlaybackPosition(0);
      setSelectedFrameId(playbackSequence[0].id);
    }
  }, [playbackPosition, playbackSequence, selectedFrameId]);

  const createProject = async () => {
    const name = window.prompt("Nome do projeto", "Untitled pixel art project");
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
      setSelectedAssetId(result.project.assets[0].id);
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
        body: JSON.stringify({ name: file.name, pngBase64: await pngFileToBase64(file) }),
      });
      setProject(result.project);
      setSelectedAssetId(result.project.assets[0].id);
      setSelectedFrameId(result.project.assets[0].frames[0].id);
      await refreshProject();
      setMessage("PNG importado como um novo projeto");
    } catch (issue) {
      showError(issue);
    } finally {
      setBusy(false);
    }
  };

  const addAsset = async (file?: File, referenceRole?: ReferenceRole) => {
    if (!file || !project) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary; assetId: string }>("/api/asset/import", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, name: file.name, pngBase64: await pngFileToBase64(file), referenceRole }),
      });
      setProject(result.project);
      setSelectedAssetId(result.assetId);
      if (!referenceRole) setSceneAssetId(result.assetId);
      setMessage(referenceRole ? "Referência adicionada ao projeto" : "Arte adicionada ao projeto");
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
      setSelectedAssetId(result.project.assets.find((item) => item.kind === "animation")?.id ?? result.project.assets[0]?.id ?? "");
      setSelectedFrameId(result.project.assets[0]?.frames[0]?.id ?? "");
    } catch (issue) { showError(issue); }
  };

  const undo = async () => {
    if (!project) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>("/api/undo", { method: "POST", body: JSON.stringify({ projectId: project.id, baseRevision: project.revision }) });
      setProject(result.project);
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
        body: JSON.stringify({ projectId: project.id, assetId: asset?.id, frameId: selectedFrame.id, baseRevision: project.revision }),
      });
      setProject(result.project);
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
        body: JSON.stringify({ projectId: project.id, assetId: asset?.id, frameId: selectedFrame.id, baseRevision: project.revision }),
      });
      setProject(result.project);
      setSelectedFrameId(result.selectedFrameId);
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const setDuration = async (durationTicks: number) => {
    if (!project || !selectedFrame || !Number.isInteger(durationTicks)) return;
    try {
      const result = await api<{ project: ProjectSummary }>("/api/frame/duration", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, assetId: asset?.id, frameId: selectedFrame.id, baseRevision: project.revision, durationTicks }),
      });
      setProject(result.project);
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
    } catch (issue) { showError(issue); }
    finally { setBusy(false); }
  };

  const updateTimeline = async (route: string, values: Record<string, unknown>) => {
    if (!project) return;
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>(route, {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, ...values }),
      });
      setProject(result.project);
    } catch (issue) { showError(issue); await refreshProject(); }
    finally { setBusy(false); }
  };

  const addSceneLayer = (sceneId: string, assetId: string) => void updateTimeline("/api/timeline/scene/layer/add", { sceneId, assetId });
  const updateSceneLayer = (sceneId: string, layerId: string, changes: Partial<Pick<SceneLayer, "x" | "y" | "scale" | "playback">>) => void updateTimeline("/api/timeline/scene/layer/update", { sceneId, layerId, ...changes });
  const removeSceneLayer = (sceneId: string, layerId: string) => void updateTimeline("/api/timeline/scene/layer/delete", { sceneId, layerId });
  const moveSceneLayer = (sceneId: string, layerId: string, direction: -1 | 1) => void updateTimeline("/api/timeline/scene/layer/move", { sceneId, layerId, direction });
  const setSceneTransition = (sceneId: string, kind: "cut" | "fade", durationTicks: number) => void updateTimeline("/api/timeline/scene/transition", { sceneId, kind, durationTicks });
  const setReferenceRole = (assetId: string, referenceRole: ReferenceRole | null) => void updateTimeline("/api/asset/reference-role", { assetId, referenceRole });

  const runAnimationReview = async () => {
    if (!project || !asset) return;
    setBusy(true);
    try {
      const result = await api<{ review: NonNullable<typeof review> }>("/api/animation/review", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, assetId: asset.id }),
      });
      setReview(result.review);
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
    } catch (issue) { showError(issue); }
  };

  const videoDuration = scenes.reduce((sum, scene) => sum + scene.durationTicks, 0) / 120;

  const exportVideo = async () => {
    if (!project || !asset || frames.length === 0) return;
    setBusy(true);
    setVideoProgress("Preparando vídeo…");
    setError("");
    try {
      const extension = await exportProjectVideo({
        project,
        asset,
        frames,
        scenes,
        timeline,
        onProgress: setVideoProgress,
      });
      setMessage(`Vídeo exportado em ${extension.toUpperCase()}`);
      window.setTimeout(() => setMessage(""), 2500);
    } catch (issue) {
      showError(issue);
    } finally {
      setBusy(false);
      setVideoProgress("");
    }
  };

  const exportSequence = async () => {
    if (!project) return;
    setBusy(true);
    setVideoProgress("Renderizando sequência…");
    try {
      const result = await api<{ path: string; frameCount: number }>("/api/export/sequence", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, assetId: asset?.id }),
      });
      setMessage(`${result.frameCount} quadros PNG exportados para ${result.path}`);
    } catch (issue) { showError(issue); }
    finally { setBusy(false); setVideoProgress(""); }
  };
  const exportCurrentFrame = () => {
    if (!selectedFrame || !asset || !project) return;
    window.location.href = `/api/export/frame.png?projectId=${encodeURIComponent(project.id)}&assetId=${encodeURIComponent(asset.id)}&frameId=${encodeURIComponent(selectedFrame.id)}`;
  };

  const selectTag = (tagId: string) => {
    setActiveTagId(tagId);
    playbackCycles.current = 0;
    setPlaybackPosition(0);
    setAnimationTick(0);
    const tag = asset?.tags?.find((item) => item.id === tagId);
    if (tag) setSelectedFrameId(tag.fromFrameId);
  };

  const selectFrame = (frameId: string) => {
    setSelectedFrameId(frameId);
    const index = playbackSequence.findIndex((frame) => frame.id === frameId);
    setPlaybackPosition(index >= 0 ? index : 0);
  };

  const selectAsset = (assetId: string) => {
    const nextAsset = project?.assets.find((item) => item.id === assetId);
    if (!nextAsset) return;
    setSelectedAssetId(assetId);
    setFitToView(true);
    setSelectedFrameId(nextAsset.frames[0]?.id ?? "");
    setPlaybackPosition(0);
    setActiveTagId("");
    setAnimationTick(0);
    setPlaying(false);
  };

  if (!project || !asset || !selectedFrame) {
    return <main className="loading"><span className="brand-mark">F</span><p>Preparando seu espaço de pixel art…</p></main>;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Framefolk início"><span className="brand-mark">F</span><span>framefolk</span></a>
        <div className="project-heading">
          <span className="eyebrow">Projeto</span>
          <select value={project.id} onChange={(event) => changeProject(event.target.value)} aria-label="Projeto aberto" title={project.name}>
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
            <div className="asset-title"><span className="asset-icon">▧</span><div><select aria-label="Asset selecionado" value={asset.id} onChange={(event) => selectAsset(event.target.value)}>{project.assets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><span>{asset.width} × {asset.height} px</span></div></div>
            <div className="canvas-controls">
              <button className="icon-control" onClick={undo} disabled={busy} aria-label="Desfazer última alteração" title="Desfazer">↶</button>
              <span className="toolbar-divider" />
              <button className="icon-control" onClick={() => { setFitToView(false); setZoom((value) => Math.max(1, value - 2)); }} aria-label="Diminuir zoom">−</button>
              <span className="zoom-label">{zoom}×</span>
              <button className="icon-control" onClick={() => { setFitToView(false); setZoom((value) => Math.min(20, value + 2)); }} aria-label="Aumentar zoom">+</button>
              <button className="icon-control fit-control" onClick={() => setFitToView(true)} aria-label="Enquadrar canvas" title="Enquadrar canvas">⛶</button>
              <button className="button button-subtle export-button" onClick={exportCurrentFrame}>Exportar PNG</button>
            </div>
          </div>

          <div className="canvas-stage" ref={canvasStageRef}>
            <div className="canvas-mat" ref={canvasMatRef}>
              <PixelCanvas
                project={project}
                asset={asset}
                frame={selectedFrame}
                previousFrameId={previousFrameId}
                nextFrameId={nextFrameId}
                onionSkin={onionSkin}
                activeLayerId={activeLayerId}
                animationTick={animationTick}
                zoom={zoom}
                color={color}
                eraser={eraser}
                onStroke={saveStroke}
                onError={showError}
              />
            </div>
          </div>

          <footer className="canvas-status"><span>{project.canvas.width} × {project.canvas.height} px</span><span>Zoom {zoom}×</span><span>Revisão {project.revision}</span></footer>
        </section>

        <aside className="inspector">
          <div className="panel-tabs" role="tablist" aria-label="Modo de trabalho">
            <button role="tab" aria-selected={panel === "art"} className={panel === "art" ? "active" : ""} onClick={() => setPanel("art")}>Arte</button>
            <button role="tab" aria-selected={panel === "animation"} className={panel === "animation" ? "active" : ""} onClick={() => setPanel("animation")}>Animação</button>
            <button role="tab" aria-selected={panel === "video"} className={panel === "video" ? "active" : ""} onClick={() => setPanel("video")}>Vídeo</button>
          </div>
          {panel !== "video" ? (
            <AnimationPanel
              section={panel}
              project={project}
              asset={asset}
              frames={frames}
              selectedFrame={selectedFrame}
              playing={playing}
              busy={busy}
              onionSkin={onionSkin}
              activeLayerId={activeLayerId}
              activeTagId={activeTagId}
              onTogglePlayback={() => {
                if (!playing) {
                  playbackCycles.current = 0;
                  setAnimationTick(0);
                  if (playbackMode === "once" && playbackPosition >= playbackSequence.length - 1) {
                    setPlaybackPosition(0);
                    setSelectedFrameId(playbackSequence[0]?.id ?? selectedFrame.id);
                  }
                }
                setPlaying((value) => !value);
              }}
              onToggleOnionSkin={() => setOnionSkin((value) => !value)}
              onAddFrame={addFrame}
              onDeleteFrame={deleteFrame}
              onSelectFrame={selectFrame}
              onSetDuration={setDuration}
              onSetKeyPose={setKeyPose}
              onSetPlaybackMode={setPlaybackMode}
              onSelectLayer={setActiveLayerId}
              onAddLayer={addLayer}
              onUpdateLayer={updateLayer}
              onMoveLayer={moveLayer}
              onDeleteLayer={deleteLayer}
              onSelectTag={selectTag}
              onAddTag={addTag}
              onDeleteTag={deleteTag}
              onAddColorCycle={addColorCycle}
              onDeleteColorCycle={deleteColorCycle}
              review={review}
              onReview={runAnimationReview}
            />
          ) : (
            <VideoPanel
              project={project}
              assetId={sceneAssetId}
              scenes={scenes}
              timeline={timeline}
              durationSeconds={videoDuration}
              busy={busy || frames.length === 0}
              progress={videoProgress}
              onAssetChange={setSceneAssetId}
              onAddScene={addScene}
              onAddAsset={addAsset}
              onAddSceneLayer={addSceneLayer}
              onUpdateSceneLayer={updateSceneLayer}
              onRemoveSceneLayer={removeSceneLayer}
              onMoveSceneLayer={moveSceneLayer}
              onReferenceRoleChange={setReferenceRole}
              onMoveScene={moveScene}
              onRemoveScene={removeScene}
              onSetSceneDuration={setSceneDuration}
              onSetTransition={setSceneTransition}
              onExport={exportVideo}
              onExportSequence={exportSequence}
            />
          )}
        </aside>
      </div>

      {(message || error) && <div className={`toast ${error ? "toast-error" : ""}`} role="status">{error || message}</div>}
    </main>
  );
}
