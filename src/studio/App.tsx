import { useCallback, useEffect, useState } from "react";
import type { DrawPixel, ProjectSummary } from "../core/types.js";
import { AnimationPanel } from "./AnimationPanel.js";
import { api, pngFileToBase64 } from "./api.js";
import { exportProjectVideo } from "./exportVideo.js";
import { PixelCanvas } from "./PixelCanvas.js";
import { VideoPanel } from "./VideoPanel.js";
import type { ProjectListItem } from "./api.js";

export function App() {
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState("");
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
    setProjects(listResult.projects);
    setSelectedFrameId((current) => projectResult.project.assets[0]?.frames.some((frame) => frame.id === current)
      ? current
      : projectResult.project.assets[0]?.frames[0]?.id ?? "");
  }, []);

  useEffect(() => {
    refreshProject().catch((issue: Error) => setError(issue.message));
  }, [refreshProject]);

  useEffect(() => {
    if (project && !project.assets.some((item) => item.id === sceneAssetId)) {
      setSceneAssetId(project.assets[0]?.id ?? "");
    }
  }, [project, sceneAssetId]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const frame = selectedFrame;
    const timeout = window.setTimeout(() => {
      const index = frames.findIndex((item) => item.id === frame?.id);
      setSelectedFrameId(frames[(index + 1) % frames.length].id);
    }, Math.max(50, ((frame?.durationTicks ?? 10) * 1000) / 120));
    return () => window.clearTimeout(timeout);
  }, [playing, frames, selectedFrame]);

  const showError = useCallback((issue: unknown) => {
    setError(issue instanceof Error ? issue.message : "Algo deu errado.");
    window.setTimeout(() => setError(""), 5000);
  }, []);

  const saveStroke = async (pixels: DrawPixel[]) => {
    if (!pixels.length || !project || !selectedFrame) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ project: ProjectSummary; changedPixels: number }>("/api/draw", {
        method: "POST",
        body: JSON.stringify({
          projectId: project.id,
          frameId: selectedFrame.id,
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
        body: JSON.stringify({ projectId: project.id, baseRevision: project.revision, name: file.name, pngBase64: await pngFileToBase64(file) }),
      });
      setProject(result.project);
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
        body: JSON.stringify({ projectId: project.id, frameId: selectedFrame.id, baseRevision: project.revision }),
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
        body: JSON.stringify({ projectId: project.id, frameId: selectedFrame.id, baseRevision: project.revision }),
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
        body: JSON.stringify({ projectId: project.id, frameId: selectedFrame.id, baseRevision: project.revision, durationTicks }),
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
              <PixelCanvas
                project={project}
                frame={selectedFrame}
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
          <div className="panel-tabs">
            <button className={panel === "sprite" ? "active" : ""} onClick={() => setPanel("sprite")}>Sprite</button>
            <button className={panel === "video" ? "active" : ""} onClick={() => setPanel("video")}>Vídeo</button>
          </div>
          {panel === "sprite" ? (
            <AnimationPanel
              project={project}
              asset={asset}
              frames={frames}
              selectedFrame={selectedFrame}
              playing={playing}
              busy={busy}
              onTogglePlayback={() => setPlaying((value) => !value)}
              onAddFrame={addFrame}
              onDeleteFrame={deleteFrame}
              onSelectFrame={setSelectedFrameId}
              onSetDuration={setDuration}
            />
          ) : (
            <VideoPanel
              project={project}
              assetId={sceneAssetId}
              scenes={scenes}
              durationSeconds={videoDuration}
              busy={busy || frames.length === 0}
              progress={videoProgress}
              onAssetChange={setSceneAssetId}
              onAddScene={addScene}
              onAddAsset={addAsset}
              onMoveScene={moveScene}
              onRemoveScene={removeScene}
              onSetSceneDuration={setSceneDuration}
              onExport={exportVideo}
            />
          )}
        </aside>
      </div>

      {(message || error) && <div className={`toast ${error ? "toast-error" : ""}`} role="status">{error || message}</div>}
    </main>
  );
}
