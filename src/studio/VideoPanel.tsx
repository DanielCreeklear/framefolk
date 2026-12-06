import type { ProjectSummary, VideoScene } from "../core/types.js";

interface VideoPanelProps {
  project: ProjectSummary;
  assetId: string;
  scenes: VideoScene[];
  durationSeconds: number;
  busy: boolean;
  progress: string;
  onAssetChange: (assetId: string) => void;
  onAddScene: () => void;
  onAddAsset: (file?: File) => void;
  onMoveScene: (sceneId: string, direction: -1 | 1) => void;
  onRemoveScene: (sceneId: string) => void;
  onSetSceneDuration: (sceneId: string, durationTicks: number) => void;
  onExport: () => void;
}

export function VideoPanel({
  project,
  assetId,
  scenes,
  durationSeconds,
  busy,
  progress,
  onAssetChange,
  onAddScene,
  onAddAsset,
  onMoveScene,
  onRemoveScene,
  onSetSceneDuration,
  onExport,
}: VideoPanelProps) {
  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">SEQUÊNCIA DE CENAS</span>
        <span className="frame-count">{scenes.length} / 20</span>
      </div>
      <p className="panel-description">Monte um vídeo curto com sprites e animações do projeto. Cada cena pode mostrar um asset.</p>

      <div className="scene-add-row">
        <select value={assetId} onChange={(event) => onAssetChange(event.target.value)} aria-label="Asset para nova cena">
          {project.assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
        </select>
        <button className="button button-primary" onClick={onAddScene} disabled={busy || !assetId || scenes.length >= 20}>
          Adicionar cena
        </button>
      </div>

      <label className="button button-subtle add-art-button">
        Adicionar arte PNG ao projeto
        <input type="file" accept="image/png,.png" onChange={(event) => onAddAsset(event.target.files?.[0])} />
      </label>

      <div className="scene-list">
        {scenes.map((scene, index) => {
          const layerAsset = project.assets.find((asset) => asset.id === scene.layers[0]?.assetId);
          return (
            <article className="scene-card" key={scene.id}>
              <div className="scene-card-top">
                <span className="scene-index">{String(index + 1).padStart(2, "0")}</span>
                <strong>{layerAsset?.name ?? "Asset ausente"}</strong>
                <div className="scene-actions">
                  <button onClick={() => onMoveScene(scene.id, -1)} disabled={index === 0} title="Mover para cima">↑</button>
                  <button onClick={() => onMoveScene(scene.id, 1)} disabled={index === scenes.length - 1} title="Mover para baixo">↓</button>
                  <button className="danger-control" onClick={() => onRemoveScene(scene.id)} title="Remover cena">×</button>
                </div>
              </div>
              <div className="scene-card-bottom">
                <span>Duração</span>
                <div className="duration-input">
                  <input
                    key={`${scene.id}-${project.revision}`}
                    type="number"
                    min="0.04"
                    max="30"
                    step="0.04"
                    defaultValue={(scene.durationTicks / 120).toFixed(2)}
                    onBlur={(event) => onSetSceneDuration(scene.id, Math.max(5, Math.round(Number(event.target.value) * 120 / 5) * 5))}
                  />
                  <span>s</span>
                </div>
              </div>
            </article>
          );
        })}
        {scenes.length === 0 && <div className="empty-scenes"><span>▤</span><p>Adicione arte ou uma animação como primeira cena.</p></div>}
      </div>

      <div className="video-summary">
        <span>Duração estimada</span>
        <strong>{durationSeconds.toFixed(2)} s</strong>
      </div>
      <button className="video-export-primary" onClick={onExport} disabled={busy}>
        <span>{progress || "Exportar vídeo"}</span>
        <span>↗</span>
      </button>
      <div className="inspector-note">
        <span className="note-icon">i</span>
        <p>Vídeo sem trilha sonora nesta fatia. A animação original e as cenas continuam editáveis no projeto.</p>
      </div>
    </>
  );
}
