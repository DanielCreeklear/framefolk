import { useState } from "react";
import type { ProjectSummary, ReferenceRole, SceneLayer, VideoScene, VideoTimeline } from "../core/types.js";

interface VideoPanelProps {
  project: ProjectSummary;
  assetId: string;
  scenes: VideoScene[];
  timeline: VideoTimeline;
  durationSeconds: number;
  busy: boolean;
  progress: string;
  onAssetChange: (assetId: string) => void;
  onAddScene: () => void;
  onAddAsset: (file: File | undefined, role?: ReferenceRole) => void;
  onAddSceneLayer: (sceneId: string, assetId: string) => void;
  onUpdateSceneLayer: (sceneId: string, layerId: string, changes: Partial<Pick<SceneLayer, "x" | "y" | "scale" | "playback">>) => void;
  onRemoveSceneLayer: (sceneId: string, layerId: string) => void;
  onMoveSceneLayer: (sceneId: string, layerId: string, direction: -1 | 1) => void;
  onReferenceRoleChange: (assetId: string, role: ReferenceRole | null) => void;
  onMoveScene: (sceneId: string, direction: -1 | 1) => void;
  onRemoveScene: (sceneId: string) => void;
  onSetSceneDuration: (sceneId: string, durationTicks: number) => void;
  onSetTransition: (sceneId: string, kind: "cut" | "fade", durationTicks: number) => void;
  onExport: () => void;
  onExportSequence: () => void;
}

const referenceRoles: Array<{ value: ReferenceRole; label: string }> = [
  { value: "character", label: "Personagem" },
  { value: "background", label: "Cenário" },
  { value: "style", label: "Estilo e paleta" },
  { value: "pose", label: "Pose" },
  { value: "prop", label: "Objeto" },
];

export function VideoPanel({
  project, assetId, scenes, timeline, durationSeconds, busy, progress,
  onAssetChange, onAddScene, onAddAsset, onAddSceneLayer, onUpdateSceneLayer,
  onRemoveSceneLayer, onMoveSceneLayer, onReferenceRoleChange, onMoveScene, onRemoveScene,
  onSetSceneDuration, onSetTransition, onExport, onExportSequence,
}: VideoPanelProps) {
  const [importRole, setImportRole] = useState<ReferenceRole | "artwork">("background");
  const [layerAssetIds, setLayerAssetIds] = useState<Record<string, string>>({});
  const artworkAssets = project.assets.filter((asset) => !asset.referenceRole);
  const references = project.assets.filter((asset) => asset.referenceRole);

  return (
    <>
      <div className="panel-heading">
        <h2>Vídeo</h2>
        <span className="frame-count">{scenes.length} / 20 cenas</span>
      </div>
      <p className="panel-description">Monte cenas com camadas editáveis. Reaproveite o mesmo cenário e personagem para manter a continuidade.</p>

      <details className="reference-board" open={references.length > 0}>
        <summary>Referências visuais <span>{references.length}</span></summary>
        <p>Referências orientam o desenho e não podem entrar no vídeo até virarem arte.</p>
        <div className="reference-import-row">
          <select value={importRole} onChange={(event) => setImportRole(event.target.value as ReferenceRole | "artwork")} aria-label="Papel do PNG importado">
            <option value="background">Referência de cenário</option>
            <option value="character">Referência de personagem</option>
            <option value="style">Referência de estilo e paleta</option>
            <option value="pose">Referência de pose</option>
            <option value="prop">Referência de objeto</option>
            <option value="artwork">Arte pronta para usar</option>
          </select>
          <label className="button button-subtle file-button">
            Importar PNG
            <input type="file" accept="image/png,.png" onChange={(event) => onAddAsset(event.target.files?.[0], importRole === "artwork" ? undefined : importRole)} />
          </label>
        </div>
        {references.map((reference) => (
          <div className="reference-row" key={reference.id}>
            <strong>{reference.name}</strong>
            <select value={reference.referenceRole} onChange={(event) => onReferenceRoleChange(reference.id, event.target.value ? event.target.value as ReferenceRole : null)} aria-label={`Papel de referência de ${reference.name}`}>
              {referenceRoles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
              <option value="">Converter em arte</option>
            </select>
          </div>
        ))}
      </details>

      <div className="scene-add-row">
        <select value={assetId} onChange={(event) => onAssetChange(event.target.value)} aria-label="Arte para nova cena" disabled={artworkAssets.length === 0}>
          {artworkAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
          {artworkAssets.length === 0 && <option value="">Importe ou desenhe arte primeiro</option>}
        </select>
        <button className="button button-primary" onClick={onAddScene} disabled={busy || !assetId || scenes.length >= 20}>
          Adicionar cena
        </button>
      </div>

      <div className="scene-list">
        {scenes.map((scene, index) => (
          <article className="scene-card" key={scene.id}>
            <div className="scene-card-top">
              <span className="scene-index">{String(index + 1).padStart(2, "0")}</span>
              <strong>{scene.layers.length} camada(s)</strong>
              <div className="scene-actions">
                <button onClick={() => onMoveScene(scene.id, -1)} disabled={index === 0} title="Mover para cima">↑</button>
                <button onClick={() => onMoveScene(scene.id, 1)} disabled={index === scenes.length - 1} title="Mover para baixo">↓</button>
                <button className="danger-control" onClick={() => onRemoveScene(scene.id)} title="Remover cena">×</button>
              </div>
            </div>
            <img
              className="scene-preview"
              src={`/api/timeline/scene-preview.png?projectId=${encodeURIComponent(project.id)}&sceneId=${encodeURIComponent(scene.id)}&revision=${project.revision}`}
              alt={`Prévia composta da cena ${index + 1}`}
            />
            {scene.layers.map((layer, layerIndex) => {
              const layerAsset = project.assets.find((item) => item.id === layer.assetId);
              const layerId = layer.id ?? `${scene.id}:layer:${layerIndex}`;
              return (
                <div className="scene-layer-row" key={layerId}>
                  <div className="scene-layer-heading">
                    <strong title={layerAsset?.name}>{layer.name ?? layerAsset?.name ?? "Arte ausente"}</strong>
                    <div>
                      <button className="mini-control" aria-label="Trazer camada para frente" title="Trazer para frente" disabled={layerIndex === scene.layers.length - 1 || busy} onClick={() => onMoveSceneLayer(scene.id, layerId, 1)}>↑</button>
                      <button className="mini-control" aria-label="Enviar camada para trás" title="Enviar para trás" disabled={layerIndex === 0 || busy} onClick={() => onMoveSceneLayer(scene.id, layerId, -1)}>↓</button>
                      <button className="mini-control danger-control" aria-label={`Remover camada ${layer.name ?? layerAsset?.name ?? ""}`} disabled={scene.layers.length === 1 || busy} onClick={() => onRemoveSceneLayer(scene.id, layerId)}>×</button>
                    </div>
                  </div>
                  <div className="scene-layer-controls">
                    <label>X<input aria-label={`X de ${layer.name ?? layerAsset?.name ?? "camada"}`} type="number" value={layer.x} onBlur={(event) => onUpdateSceneLayer(scene.id, layerId, { x: Number(event.target.value) })} /></label>
                    <label>Y<input aria-label={`Y de ${layer.name ?? layerAsset?.name ?? "camada"}`} type="number" value={layer.y} onBlur={(event) => onUpdateSceneLayer(scene.id, layerId, { y: Number(event.target.value) })} /></label>
                    <label>Escala<input aria-label={`Escala de ${layer.name ?? layerAsset?.name ?? "camada"}`} type="number" min="1" max="8" value={layer.scale} onBlur={(event) => onUpdateSceneLayer(scene.id, layerId, { scale: Number(event.target.value) })} /></label>
                    <select aria-label={`Reprodução de ${layer.name ?? layerAsset?.name ?? "camada"}`} value={layer.playback} onChange={(event) => onUpdateSceneLayer(scene.id, layerId, { playback: event.target.value as SceneLayer["playback"] })}>
                      <option value="holdLast">Parada</option><option value="loop">Loop</option><option value="once">Uma vez</option><option value="pingPong">Ida e volta</option><option value="pingPongReverse">Volta e ida</option>
                    </select>
                  </div>
                </div>
              );
            })}
            <div className="scene-add-row scene-layer-add">
              <select
                value={layerAssetIds[scene.id] ?? artworkAssets[0]?.id ?? ""}
                onChange={(event) => setLayerAssetIds((current) => ({ ...current, [scene.id]: event.target.value }))}
                aria-label={`Arte para adicionar à cena ${index + 1}`}
                disabled={artworkAssets.length === 0 || scene.layers.length >= 8}
              >
                {artworkAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
              </select>
              <button className="button button-subtle" onClick={() => onAddSceneLayer(scene.id, layerAssetIds[scene.id] ?? artworkAssets[0]?.id ?? "")} disabled={busy || artworkAssets.length === 0 || scene.layers.length >= 8}>+ Camada</button>
            </div>
            <div className="scene-card-bottom">
              <label>Duração</label>
              <div className="duration-input">
                <input
                  key={`${scene.id}-${project.revision}`}
                  type="number" min="0.04" max="30" step={1 / timeline.fps}
                  defaultValue={(scene.durationTicks / 120).toFixed(2)}
                  onBlur={(event) => onSetSceneDuration(scene.id, Math.max(120 / timeline.fps, Math.round(Number(event.target.value) * 120 / (120 / timeline.fps)) * (120 / timeline.fps)))}
                />
                <span>s</span>
              </div>
              <select
                value={scene.transitionOut.kind}
                aria-label={`Transição depois da cena ${index + 1}`}
                onChange={(event) => onSetTransition(scene.id, event.target.value as "cut" | "fade", event.target.value === "fade" ? Math.min(Math.round(scene.durationTicks / 4 / (120 / timeline.fps)) * (120 / timeline.fps), Math.floor(scene.durationTicks / 2 / (120 / timeline.fps)) * (120 / timeline.fps)) : 0)}
              >
                <option value="cut">Corte</option>
                <option value="fade">Fade para preto</option>
              </select>
              {scene.transitionOut.kind === "fade" && <label className="transition-duration">Fade<input
                key={`${scene.id}-fade-${project.revision}`}
                type="number"
                min={(120 / timeline.fps).toFixed(2)}
                max={(scene.durationTicks / 240).toFixed(2)}
                step={(1 / timeline.fps).toFixed(3)}
                defaultValue={(scene.transitionOut.durationTicks / 120).toFixed(2)}
                onBlur={(event) => onSetTransition(scene.id, "fade", Math.min(Math.floor(scene.durationTicks / 2 / (120 / timeline.fps)) * (120 / timeline.fps), Math.max(120 / timeline.fps, Math.round(Number(event.target.value) * timeline.fps) * (120 / timeline.fps))))}
              /> s</label>}
            </div>
          </article>
        ))}
        {scenes.length === 0 && <div className="empty-scenes"><span>▤</span><p>Adicione uma cena e coloque cenário, personagem e objetos em camadas separadas.</p></div>}
      </div>

      <div className="video-summary">
        <span>Duração estimada</span>
        <strong>{durationSeconds.toFixed(2)} s</strong>
      </div>
      <button className="video-export-primary" onClick={onExport} disabled={busy}>
        <span>{progress || "Exportar vídeo"}</span>
      </button>
      <button className="button button-subtle sequence-export" onClick={onExportSequence} disabled={busy}>
        Exportar sequência PNG determinística
      </button>
      <div className="inspector-note">
        <span className="note-icon">i</span>
        <p>Faça o plano, use referências consistentes e anime o personagem quadro a quadro. Movimento de câmera sozinho não substitui a ação do personagem.</p>
      </div>
    </>
  );
}
