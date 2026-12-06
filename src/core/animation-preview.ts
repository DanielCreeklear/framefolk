import { PNG } from "pngjs";

const COLUMNS = 6;
const CELL_SIZE = 48;
const GAP = 4;

export function createAnimationContactSheet(framePngs: Buffer[]): Buffer {
  if (framePngs.length === 0) throw new Error("Selecione pelo menos um frame para visualizar.");

  const frames = framePngs.map((buffer) => PNG.sync.read(buffer));
  const rows = Math.ceil(frames.length / COLUMNS);
  const sheet = new PNG({
    width: COLUMNS * CELL_SIZE + (COLUMNS - 1) * GAP,
    height: rows * CELL_SIZE + (rows - 1) * GAP,
  });

  for (const [index, frame] of frames.entries()) {
    const scale = Math.min(1, CELL_SIZE / frame.width, CELL_SIZE / frame.height);
    const width = Math.max(1, Math.round(frame.width * scale));
    const height = Math.max(1, Math.round(frame.height * scale));
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    const left = column * (CELL_SIZE + GAP) + Math.floor((CELL_SIZE - width) / 2);
    const top = row * (CELL_SIZE + GAP) + Math.floor((CELL_SIZE - height) / 2);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const sourceOffset = (Math.floor(y / scale) * frame.width + Math.floor(x / scale)) * 4;
        const targetOffset = ((top + y) * sheet.width + left + x) * 4;
        frame.data.copy(sheet.data, targetOffset, sourceOffset, sourceOffset + 4);
      }
    }
  }

  return PNG.sync.write(sheet);
}
