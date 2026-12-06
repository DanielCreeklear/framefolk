import type { PixelAsset, PixelLayer } from "../core/types.js";

interface LayerPanelProps {
  asset: PixelAsset;
  activeLayerId: string;
  busy: boolean;
  onSelect: (layerId: string) => void;
  onAdd: () => void;
  onUpdate: (layerId: string, changes: Partial<PixelLayer>) => void;
  onMove: (layerId: string, direction: -1 | 1) => void;
  onDelete: (layerId: string) => void;
}

export function LayerPanel({ asset, activeLayerId, busy, onSelect, onAdd, onUpdate, onMove, onDelete }: LayerPanelProps) {
  const layers = asset.layers ?? [];
  return (
    <section className="inspector-section layer-panel">
      <div className="section-heading"><span className="field-label">Camadas e cels</span><button className="small-action" onClick={onAdd} disabled={busy || layers.length >= 16}>＋ Camada</button></div>
      {layers.length === 0 ? (
        <button className={`layer-row ${activeLayerId === "base" ? "active" : ""}`} onClick={() => onSelect("base")}>Artwork <small>camada única</small></button>
      ) : [...layers].reverse().map((layer) => {
        const index = layers.findIndex((item) => item.id === layer.id);
        const opacityValue = String(Math.round(layer.opacity * 100));
        return (
        <div key={layer.id} className={`layer-row ${activeLayerId === layer.id ? "active" : ""}`}>
          <button className="layer-select" onClick={() => onSelect(layer.id)}>{layer.name}<small>{Math.round(layer.opacity * 100)}%</small></button>
          <button className="mini-control" aria-label={layer.visible ? "Ocultar camada" : "Mostrar camada"} title={layer.visible ? "Ocultar" : "Mostrar"} onClick={() => onUpdate(layer.id, { visible: !layer.visible })}>{layer.visible ? "◉" : "○"}</button>
          <button className="mini-control" aria-label="Mover camada para cima" disabled={busy || index === layers.length - 1} onClick={() => onMove(layer.id, 1)}>↑</button>
          <button className="mini-control" aria-label="Mover camada para baixo" disabled={busy || index === 0} onClick={() => onMove(layer.id, -1)}>↓</button>
          <button className="mini-control danger-control" aria-label="Excluir camada" disabled={busy || layers.length <= 1} onClick={() => onDelete(layer.id)}>×</button>
          {activeLayerId === layer.id && <select aria-label={`Opacidade de ${layer.name}`} className="layer-opacity text-field" value={opacityValue} onChange={(event) => onUpdate(layer.id, { opacity: Number(event.target.value) / 100 })}><option value={opacityValue}>Opacidade {opacityValue}%</option><option value="100">Opacidade 100%</option><option value="75">Opacidade 75%</option><option value="50">Opacidade 50%</option><option value="25">Opacidade 25%</option><option value="0">Opacidade 0%</option></select>}
        </div>
        );
      })}
      <p className="panel-description">Cada cel guarda o desenho dessa camada em um frame.</p>
    </section>
  );
}
