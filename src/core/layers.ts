import { randomUUID } from "node:crypto";
import { PNG } from "pngjs";
import { createBlankPng, decodePng, readFrame } from "./project.js";
import type { AnimationFrame, PixelAsset, PixelLayer } from "./types.js";

export interface LayerFileChange {
  path: string;
  content: Buffer | null;
}

export async function prepareLayers(directory: string, asset: PixelAsset): Promise<LayerFileChange[]> {
  if (asset.layers?.length) return [];

  const baseLayer: PixelLayer = {
    id: randomUUID(),
    name: "Artwork",
    visible: true,
    opacity: 1,
  };
  asset.layers = [baseLayer];
  const changes: LayerFileChange[] = [];

  for (const frame of asset.frames) {
    const celPath = `assets/sprites/${asset.id}/layers/${baseLayer.id}/${frame.id}.png`;
    frame.cels = { ...frame.cels, [baseLayer.id]: celPath };
    changes.push({ path: celPath, content: await readFrame(directory, frame.file) });
  }
  return changes;
}

export function frameCelPath(frame: AnimationFrame, layer: PixelLayer): string | undefined {
  return frame.cels?.[layer.id];
}

export function compositeLayerImages(asset: PixelAsset, images: Map<string, PNG>): PNG {
  const composite = new PNG({ width: asset.width, height: asset.height });
  for (const layer of asset.layers ?? []) {
    if (!layer.visible || layer.opacity <= 0) continue;
    const image = images.get(layer.id);
    if (!image) continue;
    if (image.width !== asset.width || image.height !== asset.height) {
      throw new Error("As cels de uma camada precisam ter as dimensões do asset.");
    }

    for (let offset = 0; offset < composite.data.length; offset += 4) {
      const sourceAlpha = image.data[offset + 3] / 255 * layer.opacity;
      if (sourceAlpha === 0) continue;
      const destinationAlpha = composite.data[offset + 3] / 255;
      const outputAlpha = sourceAlpha + destinationAlpha * (1 - sourceAlpha);
      for (let channel = 0; channel < 3; channel += 1) {
        composite.data[offset + channel] = Math.round(
          (image.data[offset + channel] * sourceAlpha
            + composite.data[offset + channel] * destinationAlpha * (1 - sourceAlpha)) / outputAlpha,
        );
      }
      composite.data[offset + 3] = Math.round(outputAlpha * 255);
    }
  }
  return composite;
}

export async function renderCompositedFrame(
  directory: string,
  asset: PixelAsset,
  frame: AnimationFrame,
  overrides = new Map<string, PNG>(),
): Promise<PNG> {
  const images = new Map<string, PNG>();
  for (const layer of asset.layers ?? []) {
    const celPath = frameCelPath(frame, layer);
    const override = overrides.get(layer.id);
    if (override) images.set(layer.id, override);
    else if (celPath) images.set(layer.id, decodePng(await readFrame(directory, celPath)));
  }
  return compositeLayerImages(asset, images);
}

export async function readCompositedFrame(directory: string, asset: PixelAsset, frame: AnimationFrame): Promise<Buffer> {
  if (!asset.layers?.length || !frame.cels) return readFrame(directory, frame.file);
  return PNG.sync.write(await renderCompositedFrame(directory, asset, frame));
}

export function newTransparentCel(width: number, height: number): Buffer {
  return createBlankPng(width, height);
}
