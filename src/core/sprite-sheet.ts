import { PNG } from "pngjs";
import type { PixelAsset, ProjectManifest } from "./types.js";

const MAX_SPRITE_SHEET_PIXELS = 16_777_216;
const MAX_COLUMNS = 8;

export function spriteSheetSize(asset: PixelAsset) {
  const columns = Math.min(MAX_COLUMNS, asset.frames.length);
  const rows = Math.ceil(asset.frames.length / columns);
  return { columns, rows, width: columns * asset.width, height: rows * asset.height };
}

export function createSpriteSheet(asset: PixelAsset, images: PNG[]): PNG {
  const size = spriteSheetSize(asset);
  if (size.width * size.height > MAX_SPRITE_SHEET_PIXELS) {
    throw new Error("A sprite sheet excederia o limite inicial de memória. Exporte menos frames por vez.");
  }
  if (images.length !== asset.frames.length) throw new Error("A quantidade de imagens não corresponde aos frames do asset.");

  const sheet = new PNG({ width: size.width, height: size.height });
  images.forEach((image, index) => {
    if (image.width !== asset.width || image.height !== asset.height) {
      throw new Error("Todos os frames da animação precisam ter as mesmas dimensões.");
    }
    PNG.bitblt(image, sheet, 0, 0, asset.width, asset.height,
      (index % size.columns) * asset.width,
      Math.floor(index / size.columns) * asset.height);
  });
  return sheet;
}

export function createSpriteSheetMetadata(manifest: ProjectManifest, asset: PixelAsset) {
  const size = spriteSheetSize(asset);
  return {
    frames: Object.fromEntries(asset.frames.map((frame, index) => [frame.id, {
      frame: {
        x: (index % size.columns) * asset.width,
        y: Math.floor(index / size.columns) * asset.height,
        w: asset.width,
        h: asset.height,
      },
      durationTicks: frame.durationTicks,
      durationMs: frame.durationTicks * (1000 / manifest.timebase),
      keyPose: frame.keyPose ?? false,
    }])),
    meta: {
      app: "Framefolk",
      image: `${asset.name}-sheet.png`,
      size: { w: size.width, h: size.height },
      scale: 1,
      playbackMode: asset.playbackMode ?? "loop",
      tags: asset.tags ?? [],
      paletteCycles: asset.paletteCycles ?? [],
    },
  };
}
