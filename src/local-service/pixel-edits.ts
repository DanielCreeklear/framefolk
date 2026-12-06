import { PNG } from "pngjs";
import type { DrawPixel, ProjectManifest } from "../core/types.js";
import { fail } from "./http.js";

function decodeColor(value: string): [number, number, number, number] {
  if (value === "transparent") return [0, 0, 0, 0];
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw fail("Use uma cor hexadecimal no formato #RRGGBB.");
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
    255,
  ];
}

export function applyPixels(manifest: ProjectManifest, image: PNG, pixels: DrawPixel[]) {
  const seen = new Set<string>();
  let changedPixels = 0;
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;

  for (const pixel of pixels) {
    if (!Number.isInteger(pixel.x) || !Number.isInteger(pixel.y)
      || pixel.x < 0 || pixel.x >= image.width || pixel.y < 0 || pixel.y >= image.height) {
      throw fail("O lote contém pixels fora dos limites do sprite.");
    }

    const color = decodeColor(pixel.color);
    if (manifest.palette.mode === "strict" && color[3] > 0
      && !manifest.palette.colors.includes(pixel.color.toUpperCase())) {
      throw fail(`A cor ${pixel.color} não está na paleta do projeto.`);
    }

    const key = `${pixel.x},${pixel.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const offset = (pixel.y * image.width + pixel.x) * 4;
    if (image.data[offset] === color[0] && image.data[offset + 1] === color[1]
      && image.data[offset + 2] === color[2] && image.data[offset + 3] === color[3]) continue;

    image.data[offset] = color[0];
    image.data[offset + 1] = color[1];
    image.data[offset + 2] = color[2];
    image.data[offset + 3] = color[3];
    changedPixels += 1;
    minX = Math.min(minX, pixel.x);
    minY = Math.min(minY, pixel.y);
    maxX = Math.max(maxX, pixel.x);
    maxY = Math.max(maxY, pixel.y);
  }

  const changedBounds = changedPixels === 0
    ? null
    : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  return { changedPixels, changedBounds };
}
