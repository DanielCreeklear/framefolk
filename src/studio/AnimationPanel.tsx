import type { AnimationFrame, PixelAsset, ProjectSummary } from "../core/types.js";

interface AnimationPanelProps {
  project: ProjectSummary;
  asset: PixelAsset;
  frames: AnimationFrame[];
  selectedFrame: AnimationFrame;
  playing: boolean;
  busy: boolean;
  onTogglePlayback: () => void;
  onAddFrame: () => void;
  onDeleteFrame: () => void;
  onSelectFrame: (frameId: string) => void;
  onSetDuration: (durationTicks: number) => void;
}

export function AnimationPanel({
  project,
  asset,
  frames,
  selectedFrame,
  playing,
  busy,
  onTogglePlayback,
  onAddFrame,
  onDeleteFrame,
  onSelectFrame,
  onSetDuration,
}: AnimationPanelProps) {
  const selectedIndex = frames.findIndex((frame) => frame.id === selectedFrame.id);

  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">ANIMAÇÃO</span>
        <span className="frame-count">{frames.length} frame{frames.length === 1 ? "" : "s"}</span>
      </div>

      <div className="playback-row">
        <button className="play-button" onClick={onTogglePlayback} aria-label={playing ? "Pausar animação" : "Reproduzir animação"}>
          {playing ? "Ⅱ" : "▶"}
        </button>
        <div className="frame-position">
          <strong>{String(selectedIndex + 1).padStart(2, "0")}</strong>
          <span>/ {String(frames.length).padStart(2, "0")}</span>
        </div>
        <button className="icon-control" onClick={onAddFrame} disabled={busy || frames.length >= 120} title="Duplicar frame">＋</button>
        <button className="icon-control danger-control" onClick={onDeleteFrame} disabled={busy || frames.length <= 1} title="Excluir frame">⌫</button>
      </div>

      <div className="frame-strip">
        {frames.map((frame, index) => (
          <button
            key={frame.id}
            className={`frame-card ${frame.id === selectedFrame.id ? "active" : ""}`}
            onClick={() => onSelectFrame(frame.id)}
          >
            <span className="frame-number">{String(index + 1).padStart(2, "0")}</span>
            <span className="thumbnail-mat">
              <img
                src={`/api/frame.png?projectId=${encodeURIComponent(project.id)}&assetId=${encodeURIComponent(asset.id)}&frameId=${encodeURIComponent(frame.id)}&revision=${project.revision}`}
                alt={`Frame ${index + 1}`}
              />
            </span>
            <span className="frame-duration">{(frame.durationTicks / 120).toFixed(2)} s</span>
          </button>
        ))}
      </div>

      <div className="inspector-section">
        <label className="field-label" htmlFor="duration">Duração do frame <span>em segundos</span></label>
        <div className="duration-input">
          <input
            key={`${selectedFrame.id}-${project.revision}`}
            id="duration"
            type="number"
            min="0.01"
            max="10"
            step="0.01"
            defaultValue={(selectedFrame.durationTicks / 120).toFixed(2)}
            onBlur={(event) => onSetDuration(Math.max(1, Math.round(Number(event.target.value) * 120)))}
          />
          <span>s</span>
        </div>
      </div>

      <div className="inspector-section export-section">
        <span className="field-label">Exportar animação</span>
        <a className="export-link" href="/api/export/sprite-sheet.png">Sprite sheet <span>↗</span></a>
        <a className="export-link" href="/api/export/sprite-sheet.json">Metadados JSON <span>↗</span></a>
      </div>

      <div className="inspector-note">
        <span className="note-icon">i</span>
        <p>O projeto fica salvo localmente. Cada traço pode ser desfeito; os frames continuam editáveis.</p>
      </div>
    </>
  );
}
