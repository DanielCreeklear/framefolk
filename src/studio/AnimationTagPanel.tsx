import { useState } from "react";
import type { AnimationFrame, AnimationTag, PixelAsset, PlaybackMode } from "../core/types.js";

interface AnimationTagPanelProps {
  asset: PixelAsset;
  frames: AnimationFrame[];
  activeTagId: string;
  busy: boolean;
  onSelect: (tagId: string) => void;
  onAdd: (tag: Omit<AnimationTag, "id">) => void;
  onDelete: (tagId: string) => void;
}

export function AnimationTagPanel({ asset, frames, activeTagId, busy, onSelect, onAdd, onDelete }: AnimationTagPanelProps) {
  const [name, setName] = useState("");
  const [fromFrameId, setFromFrameId] = useState(frames[0]?.id ?? "");
  const [toFrameId, setToFrameId] = useState(frames[frames.length - 1]?.id ?? "");
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>("loop");
  const tags = asset.tags ?? [];

  const addTag = () => {
    if (!name.trim() || !fromFrameId || !toFrameId) return;
    onAdd({ name: name.trim(), fromFrameId, toFrameId, playbackMode, repeatCount: 0 });
    setName("");
  };

  return (
    <section className="inspector-section tag-panel">
      <span className="field-label">Trechos da animação</span>
      {tags.map((tag) => (
        <div className={`tag-row ${activeTagId === tag.id ? "active" : ""}`} key={tag.id}>
          <button className="tag-select" onClick={() => onSelect(activeTagId === tag.id ? "" : tag.id)}>{tag.name}<small>{tag.playbackMode}{tag.repeatCount ? ` · ×${tag.repeatCount}` : tag.playbackMode === "once" ? " · uma vez" : " · contínuo"}</small></button>
          <button className="mini-control danger-control" aria-label={`Excluir trecho ${tag.name}`} disabled={busy} onClick={() => onDelete(tag.id)}>×</button>
        </div>
      ))}
      <input className="text-field" aria-label="Nome do trecho" placeholder="Nome (ex.: idle, brilho)" value={name} onChange={(event) => setName(event.target.value)} />
      <div className="tag-range-row">
        <select aria-label="Frame inicial" value={fromFrameId} onChange={(event) => setFromFrameId(event.target.value)}>{frames.map((frame, index) => <option key={frame.id} value={frame.id}>Início {index + 1}</option>)}</select>
        <select aria-label="Frame final" value={toFrameId} onChange={(event) => setToFrameId(event.target.value)}>{frames.map((frame, index) => <option key={frame.id} value={frame.id}>Fim {index + 1}</option>)}</select>
      </div>
      <select className="text-field" aria-label="Modo do trecho" value={playbackMode} onChange={(event) => setPlaybackMode(event.target.value as PlaybackMode)}>
        <option value="loop">Loop</option><option value="once">Uma vez</option><option value="pingPong">Ida e volta</option><option value="pingPongReverse">Volta e ida</option>
      </select>
      <button className="small-action full-action" disabled={busy || !name.trim()} onClick={addTag}>Criar trecho</button>
    </section>
  );
}
