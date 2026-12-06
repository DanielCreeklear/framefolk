import { useState } from "react";
import type { PaletteCycle, PixelAsset } from "../core/types.js";

interface PaletteCyclePanelProps {
  asset: PixelAsset;
  busy: boolean;
  onAdd: (cycle: Omit<PaletteCycle, "id">) => void;
  onDelete: (cycleId: string) => void;
}

export function PaletteCyclePanel({ asset, busy, onAdd, onDelete }: PaletteCyclePanelProps) {
  const [name, setName] = useState("");
  const [colorsText, setColorsText] = useState("");
  const [stepTicks, setStepTicks] = useState(10);
  const [direction, setDirection] = useState<"forward" | "reverse">("forward");
  const cycles = asset.paletteCycles ?? [];

  const addCycle = () => {
    const colors = colorsText.split(/[ ,]+/).map((color) => color.trim()).filter(Boolean);
    if (colors.length < 2) return;
    onAdd({ name: name.trim() || `Ciclo ${cycles.length + 1}`, colors, stepTicks, direction });
    setName("");
    setColorsText("");
  };

  return (
    <section className="inspector-section palette-cycle-panel">
      <span className="field-label">Ciclos de cor</span>
      {cycles.map((cycle) => (
        <div className="tag-row" key={cycle.id}>
          <span className="cycle-label">{cycle.name}<small>{cycle.colors.length} cores · {cycle.direction}</small></span>
          <button className="mini-control danger-control" aria-label={`Excluir ciclo ${cycle.name}`} disabled={busy} onClick={() => onDelete(cycle.id)}>×</button>
        </div>
      ))}
      <input className="text-field" aria-label="Nome do ciclo" placeholder="Nome (ex.: água)" value={name} onChange={(event) => setName(event.target.value)} />
      <input className="text-field mono-field" aria-label="Cores do ciclo" placeholder="#31506f, #5487a0, #a2d3bd" value={colorsText} onChange={(event) => setColorsText(event.target.value)} />
      <label className="field-label">Tempo por cor <span>ticks</span></label>
      <input className="text-field mono-field" aria-label="Ticks por cor" type="number" min="1" max="1200" value={stepTicks} onChange={(event) => setStepTicks(Math.max(1, Number(event.target.value)))} />
      <select className="text-field" aria-label="Direção do ciclo" value={direction} onChange={(event) => setDirection(event.target.value as "forward" | "reverse")}><option value="forward">Avançar</option><option value="reverse">Recuar</option></select>
      <button className="small-action full-action" disabled={busy || colorsText.trim().length === 0} onClick={addCycle}>Adicionar ciclo</button>
    </section>
  );
}
