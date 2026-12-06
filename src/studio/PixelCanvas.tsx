import { useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { AnimationFrame, DrawPixel, ProjectSummary } from "../core/types.js";

interface PixelCanvasProps {
  project: ProjectSummary;
  frame: AnimationFrame;
  zoom: number;
  color: string;
  eraser: boolean;
  onStroke: (pixels: DrawPixel[]) => void;
  onError: (issue: unknown) => void;
}

export function PixelCanvas({ project, frame, zoom, color, eraser, onStroke, onError }: PixelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeRef = useRef(new Map<string, DrawPixel>());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let active = true;
    let imageUrl = "";
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      canvas.width = project.canvas.width;
      canvas.height = project.canvas.height;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
    };

    fetch(`/api/frame.png?projectId=${encodeURIComponent(project.id)}&frameId=${encodeURIComponent(frame.id)}&revision=${project.revision}`)
      .then((response) => {
        if (!response.ok) throw new Error("Não foi possível carregar o frame.");
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        imageUrl = URL.createObjectURL(blob);
        image.src = imageUrl;
      })
      .catch(onError);

    return () => {
      active = false;
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [frame.id, onError, project.canvas.height, project.canvas.width, project.id, project.revision]);

  const pixelAt = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.floor(((event.clientX - bounds.left) / bounds.width) * project.canvas.width),
      y: Math.floor(((event.clientY - bounds.top) / bounds.height) * project.canvas.height),
    };
  };

  const paintPoint = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= project.canvas.width || y >= project.canvas.height) return;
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
    if (pixels.length > 0) onStroke(pixels);
  };

  const size = { width: project.canvas.width * zoom, height: project.canvas.height * zoom };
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
