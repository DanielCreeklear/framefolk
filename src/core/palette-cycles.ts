import { PNG } from "pngjs";
import type { PaletteCycle } from "./types.js";

export function applyPaletteCycles(image: PNG, cycles: PaletteCycle[], ticks: number): PNG {
  if (ticks <= 0 || cycles.length === 0) return image;

  for (const cycle of cycles) {
    const shift = Math.floor(ticks / cycle.stepTicks) % cycle.colors.length;
    if (shift === 0) continue;

    const replacements = new Map<string, string>();
    cycle.colors.forEach((color, index) => {
      const direction = cycle.direction === "forward" ? 1 : -1;
      const nextColor = cycle.colors[(index + direction * shift + cycle.colors.length) % cycle.colors.length];
      replacements.set(color.toLowerCase(), nextColor);
    });

    const source = Buffer.from(image.data);
    for (let offset = 0; offset < source.length; offset += 4) {
      if (source[offset + 3] === 0) continue;
      const key = `#${source[offset].toString(16).padStart(2, "0")}${source[offset + 1].toString(16).padStart(2, "0")}${source[offset + 2].toString(16).padStart(2, "0")}`;
      const replacement = replacements.get(key);
      if (!replacement) continue;
      image.data[offset] = Number.parseInt(replacement.slice(1, 3), 16);
      image.data[offset + 1] = Number.parseInt(replacement.slice(3, 5), 16);
      image.data[offset + 2] = Number.parseInt(replacement.slice(5, 7), 16);
    }
  }
  return image;
}
