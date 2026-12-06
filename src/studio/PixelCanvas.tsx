import { useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { AnimationFrame, DrawPixel, PixelAsset, ProjectSummary } from "../core/types.js";

interface PixelCanvasProps {
  project: ProjectSummary;
  asset: PixelAsset;
  frame: AnimationFrame;
  previousFrameId?: string;
  nextFrameId?: string;
  onionSkin: boolean;
  activeLayerId: string;
  animationTick: number;
  zoom: number;
  color: string;
  eraser: boolean;
  onStroke: (pixels: DrawPixel[], layerId: string) => void;
  onError: (issue: unknown) => void;
}

export function PixelCanvas({ project, asset, frame, previousFrameId, nextFrameId, onionSkin, activeLayerId, animationTick, zoom, color, eraser, onStroke, onError }: PixelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeRef = useRef(new Map<string, DrawPixel>());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let active = true;
    const imageUrls: string[] = [];
    const loadImage = async (frameId: string) => {
      const query = new URLSearchParams({ projectId: project.id, assetId: project.assets.find((item) => item.frames.some((candidate) => candidate.id === frameId))?.id ?? "", frameId, tick: String(animationTick), revision: String(project.revision) });
      const response = await fetch(`/api/frame.png?${query.toString()}`);
      if (!response.ok) throw new Error("Não foi possível carregar o frame.");
      const imageUrl = URL.createObjectURL(await response.blob());
      imageUrls.push(imageUrl);
      const image = new Image();
      image.src = imageUrl;
      await image.decode();
      return image;
    };

    void Promise.all([
      loadImage(frame.id),
      onionSkin && previousFrameId ? loadImage(previousFrameId) : Promise.resolve(null),
      onionSkin && nextFrameId ? loadImage(nextFrameId) : Promise.resolve(null),
    ]).then(([image, previous, next]) => {
      if (!active) return;
      canvas.width = asset.width;
      canvas.height = asset.height;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      const drawGhost = (ghost: HTMLImageElement | null, tint: string) => {
        if (!ghost) return;
        const overlay = document.createElement("canvas");
        overlay.width = canvas.width;
        overlay.height = canvas.height;
        const overlayContext = overlay.getContext("2d");
        if (!overlayContext) return;
        overlayContext.drawImage(ghost, 0, 0);
        overlayContext.globalCompositeOperation = "source-in";
        overlayContext.fillStyle = tint;
        overlayContext.fillRect(0, 0, overlay.width, overlay.height);
        context.globalAlpha = 0.35;
        context.drawImage(overlay, 0, 0);
        context.globalAlpha = 1;
      };
      drawGhost(previous, "#62a8ff");
      drawGhost(next, "#ff746d");
      context.drawImage(image, 0, 0);
    }).catch(onError);

    return () => {
      active = false;
      imageUrls.forEach((imageUrl) => URL.revokeObjectURL(imageUrl));
    };
  }, [animationTick, asset.height, asset.id, asset.width, frame.id, nextFrameId, onionSkin, onError, previousFrameId, project.assets, project.id, project.revision]);

  const pixelAt = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.floor(((event.clientX - bounds.left) / bounds.width) * asset.width),
      y: Math.floor(((event.clientY - bounds.top) / bounds.height) * asset.height),
    };
  };

  const paintPoint = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= asset.width || y >= asset.height) return;
    const drawColor = eraser ? "transparent" : color;
    strokeRef.current.set(`${x},${y}`, { x, y, color: drawColor });
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    if (drawColor === "transparent") context.clearRect(x, y, 1, 1);
    else {
      context.fillStyle = drawColor;
      context.fillRect(x, y, 1, 1);
    }
  };

  const paintLine = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const dx = Math.abs(to.x - from.x);
    const dy = Math.abs(to.y - from.y);
    const stepX = from.x < to.x ? 1 : -1;
    const stepY = from.y < to.y ? 1 : -1;
    let error = dx - dy;
    let x = from.x;
    let y = from.y;

    while (true) {
      paintPoint(x, y);
      if (x === to.x && y === to.y) return;
      const twiceError = 2 * error;
      if (twiceError > -dy) { error -= dy; x += stepX; }
      if (twiceError < dx) { error += dx; y += stepY; }
    }
  };

  const startStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const point = pixelAt(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    lastPointRef.current = point;
    strokeRef.current.clear();
    paintPoint(point.x, point.y);
  };

  const continueStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const point = pixelAt(event);
    const lastPoint = lastPointRef.current;
    if (!lastPoint) return;
    paintLine(lastPoint, point);
    lastPointRef.current = point;
  };

  const finishStroke = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
    const pixels = [...strokeRef.current.values()];
    strokeRef.current.clear();
    if (pixels.length > 0) onStroke(pixels, activeLayerId);
  };

  const size = { width: asset.width * zoom, height: asset.height * zoom };
  return (
    <div className="canvas-frame" style={size}>
      <canvas
        ref={canvasRef}
        className="pixel-canvas"
        style={{ ...size, touchAction: "none" }}
        onPointerDown={startStroke}
        onPointerMove={continueStroke}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        aria-label="Canvas de pixel art"
      />
    </div>
  );
}
