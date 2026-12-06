import type { DrawPixel } from "./types.js";

export type DrawOperation =
  | { op: "setPixelRun"; x: number; y: number; colors: string[] }
  | { op: "fillRect"; x: number; y: number; width: number; height: number; color: string }
  | { op: "ellipse"; x: number; y: number; width: number; height: number; color: string; filled: boolean }
  | { op: "line"; x1: number; y1: number; x2: number; y2: number; color: string }
  | { op: "mirrorX" }
  | { op: "replaceColor"; from: string; to: string; region?: { x: number; y: number; width: number; height: number } };

const MAX_OPERATIONS = 256;
const MAX_CHANGED_PIXELS = 65_536;

function validatePoint(x: number, y: number, width: number, height: number): void {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) {
    throw new Error("Uma operação contém coordenadas fora do sprite.");
  }
}

function validateRect(x: number, y: number, width: number, height: number, canvasWidth: number, canvasHeight: number): void {
  if (![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || height < 1
    || x + width > canvasWidth || y + height > canvasHeight) {
    throw new Error("Uma operação contém um retângulo fora do sprite.");
  }
}

function colorAt(value: string): [number, number, number, number] {
  if (value === "transparent") return [0, 0, 0, 0];
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error("Use uma cor hexadecimal no formato #RRGGBB ou transparent.");
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
    255,
  ];
}

function sameColor(data: Uint8Array, offset: number, color: [number, number, number, number]): boolean {
  return data[offset] === color[0] && data[offset + 1] === color[1]
    && data[offset + 2] === color[2] && data[offset + 3] === color[3];
}

export function expandDrawingOperations(
  operations: DrawOperation[],
  width: number,
  height: number,
  sourcePixels: Uint8Array,
): DrawPixel[] {
  if (!Array.isArray(operations) || operations.length > MAX_OPERATIONS) {
    throw new Error(`Um lote pode conter até ${MAX_OPERATIONS} operações.`);
  }

  const pixels = new Map<string, DrawPixel>();
  const add = (x: number, y: number, color: string) => {
    validatePoint(x, y, width, height);
    colorAt(color);
    if (pixels.size >= MAX_CHANGED_PIXELS && !pixels.has(`${x},${y}`)) {
      throw new Error(`Um lote pode alterar até ${MAX_CHANGED_PIXELS} pixels.`);
    }
    pixels.set(`${x},${y}`, { x, y, color });
  };

  for (const operation of operations) {
    if (operation.op === "setPixelRun") {
      if (!Array.isArray(operation.colors) || operation.colors.length < 1 || operation.colors.length > width) {
        throw new Error("setPixelRun precisa conter entre 1 e a largura do sprite em cores.");
      }
      validatePoint(operation.x, operation.y, width, height);
      if (operation.x + operation.colors.length > width) throw new Error("setPixelRun ultrapassa o limite do sprite.");
      operation.colors.forEach((color, index) => add(operation.x + index, operation.y, color));
      continue;
    }

    if (operation.op === "fillRect") {
      validateRect(operation.x, operation.y, operation.width, operation.height, width, height);
      colorAt(operation.color);
      if (operation.width * operation.height > MAX_CHANGED_PIXELS) throw new Error(`fillRect ultrapassa ${MAX_CHANGED_PIXELS} pixels.`);
      for (let y = operation.y; y < operation.y + operation.height; y += 1) {
        for (let x = operation.x; x < operation.x + operation.width; x += 1) add(x, y, operation.color);
      }
      continue;
    }

    if (operation.op === "ellipse") {
      validateRect(operation.x, operation.y, operation.width, operation.height, width, height);
      colorAt(operation.color);
      if (operation.width * operation.height > MAX_CHANGED_PIXELS) {
        throw new Error(`A área da elipse não pode ultrapassar ${MAX_CHANGED_PIXELS} pixels.`);
      }
      const centerX = operation.x + (operation.width - 1) / 2;
      const centerY = operation.y + (operation.height - 1) / 2;
      const radiusX = operation.width / 2;
      const radiusY = operation.height / 2;
      const inside = (x: number, y: number) => {
        const dx = (x - centerX) / radiusX;
        const dy = (y - centerY) / radiusY;
        return dx * dx + dy * dy <= 1;
      };

      for (let y = operation.y; y < operation.y + operation.height; y += 1) {
        for (let x = operation.x; x < operation.x + operation.width; x += 1) {
          if (!inside(x, y)) continue;
          const edge = !inside(x - 1, y) || !inside(x + 1, y)
            || !inside(x, y - 1) || !inside(x, y + 1);
          if (operation.filled || edge) add(x, y, operation.color);
        }
      }
      continue;
    }

    if (operation.op === "line") {
      validatePoint(operation.x1, operation.y1, width, height);
      validatePoint(operation.x2, operation.y2, width, height);
      colorAt(operation.color);
      let x = operation.x1;
      let y = operation.y1;
      const dx = Math.abs(operation.x2 - operation.x1);
      const dy = Math.abs(operation.y2 - operation.y1);
      const sx = operation.x1 < operation.x2 ? 1 : -1;
      const sy = operation.y1 < operation.y2 ? 1 : -1;
      let error = dx - dy;
      while (true) {
        add(x, y, operation.color);
        if (x === operation.x2 && y === operation.y2) break;
        const twiceError = 2 * error;
        if (twiceError > -dy) { error -= dy; x += sx; }
        if (twiceError < dx) { error += dx; y += sy; }
      }
      continue;
    }

    if (operation.op === "mirrorX") {
      for (const pixel of [...pixels.values()]) {
        add(width - pixel.x - 1, pixel.y, pixel.color);
      }
      continue;
    }

    if (operation.op === "replaceColor") {
      const from = colorAt(operation.from);
      colorAt(operation.to);
      const region = operation.region ?? { x: 0, y: 0, width, height };
      validateRect(region.x, region.y, region.width, region.height, width, height);
      for (let y = region.y; y < region.y + region.height; y += 1) {
        for (let x = region.x; x < region.x + region.width; x += 1) {
          const offset = (y * width + x) * 4;
          if (sameColor(sourcePixels, offset, from)) add(x, y, operation.to);
        }
      }
      continue;
    }

    throw new Error("Tipo de operação de desenho desconhecido.");
  }

  return [...pixels.values()];
}
