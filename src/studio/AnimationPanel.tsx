import { useState } from "react";
import type { AnimationFrame, AnimationTag, PaletteCycle, PixelAsset, PixelLayer, PlaybackMode, ProjectSummary } from "../core/types.js";
import type { AnimationReview } from "../core/animation-review.js";
import { createMotionPlan, type MotionAction } from "../core/motion-plan.js";
import { AnimationTagPanel } from "./AnimationTagPanel.js";
import { LayerPanel } from "./LayerPanel.js";
import { PaletteCyclePanel } from "./PaletteCyclePanel.js";

interface AnimationPanelProps {
  section: "art" | "animation";
  project: ProjectSummary;
  asset: PixelAsset;
  frames: AnimationFrame[];
  selectedFrame: AnimationFrame;
  playing: boolean;
  busy: boolean;
  onionSkin: boolean;
  activeLayerId: string;
  activeTagId: string;
  onTogglePlayback: () => void;
  onToggleOnionSkin: () => void;
  onAddFrame: () => void;
  onDeleteFrame: () => void;
  onSelectFrame: (frameId: string) => void;
  onSetDuration: (durationTicks: number) => void;
  onSetKeyPose: (frameId: string, keyPose: boolean) => void;
  onSetPlaybackMode: (mode: PlaybackMode) => void;
  onSelectLayer: (layerId: string) => void;
  onAddLayer: () => void;
  onUpdateLayer: (layerId: string, changes: Partial<PixelLayer>) => void;
  onMoveLayer: (layerId: string, direction: -1 | 1) => void;
  onDeleteLayer: (layerId: string) => void;
  onSelectTag: (tagId: string) => void;
  onAddTag: (tag: Omit<AnimationTag, "id">) => void;
  onDeleteTag: (tagId: string) => void;
  onAddColorCycle: (cycle: Omit<PaletteCycle, "id">) => void;
  onDeleteColorCycle: (cycleId: string) => void;
  review: AnimationReview | null;
  onReview: () => void;
}

export function AnimationPanel({
  section,
  project,
  asset,
  frames,
  selectedFrame,
  playing,
  busy,
  onionSkin,
  activeLayerId,
  activeTagId,
  onTogglePlayback,
  onToggleOnionSkin,
  onAddFrame,
  onDeleteFrame,
  onSelectFrame,
  onSetDuration,
  onSetKeyPose,
  onSetPlaybackMode,
  onSelectLayer,
  onAddLayer,
  onUpdateLayer,
  onMoveLayer,
  onDeleteLayer,
  onSelectTag,
  onAddTag,
  onDeleteTag,
  onAddColorCycle,
  onDeleteColorCycle,
  review,
  onReview,
}: AnimationPanelProps) {
  const selectedIndex = frames.findIndex((frame) => frame.id === selectedFrame.id);
  const [motionAction, setMotionAction] = useState<MotionAction>("walk");
  const [motionDescription, setMotionDescription] = useState("");
  const [motionPlan, setMotionPlan] = useState<ReturnType<typeof createMotionPlan> | null>(null);

  if (section === "art") {
    return (
      <>
        <div className="panel-heading">
          <h2>Camadas</h2>
          <span className="frame-count">{asset.width} × {asset.height}</span>
        </div>
        <p className="panel-description">Organize o desenho em partes que você pode editar separadamente.</p>
        <LayerPanel asset={asset} activeLayerId={activeLayerId} busy={busy} onSelect={onSelectLayer} onAdd={onAddLayer} onUpdate={onUpdateLayer} onMove={onMoveLayer} onDelete={onDeleteLayer} />
        <div className="inspector-note">
          <span className="note-icon">i</span>
          <p>Desenhe diretamente no quadro. Cada camada continua editável em todos os frames.</p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="panel-heading">
        <h2>{asset.kind === "animation" || frames.length > 1 ? "Animação" : "Animação do asset"}</h2>
        <span className="frame-count">{frames.length} quadro{frames.length === 1 ? "" : "s"}</span>
      </div>

      <div className="playback-row">
        <button className="play-button" onClick={onTogglePlayback} aria-label={playing ? "Pausar animação" : "Reproduzir animação"}>
          {playing ? "Ⅱ" : "▶"}
        </button>
        <div className="frame-position">
          <strong>{String(selectedIndex + 1).padStart(2, "0")}</strong>
          <span>/ {String(frames.length).padStart(2, "0")}</span>
        </div>
        <button className="icon-control" onClick={onAddFrame} disabled={busy || frames.length >= 120} title={asset.kind === "animation" ? "Duplicar frame" : "Criar animação a partir deste asset"}>＋</button>
        <button className="icon-control danger-control" onClick={onDeleteFrame} disabled={busy || frames.length <= 1} title="Excluir frame">⌫</button>
      </div>

      <label className="onion-toggle"><input type="checkbox" checked={onionSkin} onChange={onToggleOnionSkin} /> Mostrar frames vizinhos (onion skin)</label>

      <details className="motion-guide">
        <summary>Planejar movimento antes de desenhar</summary>
        <p>Escolha os momentos principais. Depois desenhe poses-chave distintas e os quadros de passagem.</p>
        <div className="motion-guide-row">
          <select value={motionAction} onChange={(event) => setMotionAction(event.target.value as MotionAction)} aria-label="Tipo de movimento">
            <option value="idle">Respiração ou espera</option><option value="walk">Caminhar</option><option value="run">Correr</option><option value="jump">Pular</option><option value="attack">Golpear</option><option value="turn">Virar</option><option value="interact">Interagir</option><option value="custom">Outro movimento</option>
          </select>
          {motionAction === "custom" && <input value={motionDescription} onChange={(event) => setMotionDescription(event.target.value)} placeholder="Descreva a ação" aria-label="Descrição do movimento" />}
          <button className="button button-subtle" onClick={() => setMotionPlan(createMotionPlan(motionAction, motionDescription, (asset.playbackMode ?? "loop") === "loop"))}>Criar guia</button>
        </div>
        {motionPlan && <>
          <ol className="motion-beats">{motionPlan.beats.map((beat, index) => <li key={`${beat.progress}-${beat.purpose}`}><span>{Math.round(beat.progress * 100)}%</span><strong>{beat.pose}</strong><small>{beat.purpose}</small></li>)}</ol>
          <ul className="motion-notes">{motionPlan.drawingNotes.map((note) => <li key={note}>{note}</li>)}</ul>
        </>}
      </details>

      <div className="frame-strip">
        {frames.map((frame, index) => (
          <button
            key={frame.id}
            className={`frame-card ${frame.id === selectedFrame.id ? "active" : ""}`}
            onClick={() => onSelectFrame(frame.id)}
          >
            <span className="frame-number">{frame.keyPose ? "★ " : ""}{String(index + 1).padStart(2, "0")}</span>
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

      <div className="inspector-section animation-mode-section">
        <label className="field-label" htmlFor="playback-mode">Reprodução</label>
        <select id="playback-mode" className="text-field" value={asset.playbackMode ?? "loop"} onChange={(event) => onSetPlaybackMode(event.target.value as PlaybackMode)}>
          <option value="loop">Loop</option><option value="once">Uma vez</option><option value="pingPong">Ida e volta</option><option value="pingPongReverse">Volta e ida</option>
        </select>
        <button className={`small-action full-action ${selectedFrame.keyPose ? "key-pose-active" : ""}`} disabled={busy} onClick={() => onSetKeyPose(selectedFrame.id, !selectedFrame.keyPose)}>
          {selectedFrame.keyPose ? "★ Pose-chave" : "☆ Marcar pose-chave"}
        </button>
      </div>

      <div className="inspector-section export-section">
        <span className="field-label">Exportar animação</span>
        <a className="export-link" href={`/api/export/sprite-sheet.png?projectId=${encodeURIComponent(project.id)}&assetId=${encodeURIComponent(asset.id)}`}>Sprite sheet <span>PNG</span></a>
        <a className="export-link" href={`/api/export/sprite-sheet.json?projectId=${encodeURIComponent(project.id)}&assetId=${encodeURIComponent(asset.id)}`}>Metadados <span>JSON</span></a>
      </div>

      <AnimationTagPanel asset={asset} frames={frames} activeTagId={activeTagId} busy={busy} onSelect={onSelectTag} onAdd={onAddTag} onDelete={onDeleteTag} />
      <PaletteCyclePanel asset={asset} busy={busy} onAdd={onAddColorCycle} onDelete={onDeleteColorCycle} />

      {asset.kind === "animation" && <section className="inspector-section motion-review">
        <div className="section-heading"><span className="field-label">Revisão de movimento</span><button className="button button-subtle" disabled={busy} onClick={onReview}>Revisar</button></div>
        {review && <>
          <p className="review-summary">{review.distinctFrames} poses visuais em {review.frameCount} quadros · {review.averageChangedPercent}% de mudança média entre quadros.</p>
          {review.warnings.length > 0
            ? <ul>{review.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            : <p className="review-summary">Nenhum alerta automático. Confira reprodução e silhueta antes de aprovar.</p>}
          {review.loopSeamChangedPercent !== null && <p className="review-summary">Diferença na emenda do loop: {review.loopSeamChangedPercent}%.</p>}
        </>}
      </section>}

      <div className="inspector-note">
        <span className="note-icon">i</span>
        <p>O projeto fica salvo localmente. Cada traço pode ser desfeito; os frames continuam editáveis.</p>
      </div>
    </>
  );
}
