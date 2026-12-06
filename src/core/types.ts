export type RgbaColor = [number, number, number, number];

export interface AnimationFrame {
  id: string;
  file: string;
  durationTicks: number;
}

export interface PixelAsset {
  id: string;
  kind: "sprite" | "animation";
  name: string;
  width: number;
  height: number;
  frames: AnimationFrame[];
}

export interface SceneLayer {
  assetId: string;
  x: number;
  y: number;
  scale: number;
  playback: "loop" | "once" | "holdLast";
}

export interface VideoScene {
  id: string;
  durationTicks: number;
  layers: SceneLayer[];
  transitionOut: {
    kind: "cut" | "fade";
    durationTicks: number;
  };
}

export interface VideoTimeline {
  fps: 12 | 15 | 24 | 30;
  outputScale: number;
  scenes: VideoScene[];
  soundtrack: null;
}

export interface ProjectManifest {
  format: "framefolk";
  schemaVersion: 1;
  id: string;
  name: string;
  revision: number;
  canvas: {
    width: number;
    height: number;
    background: string;
  };
  palette: {
    mode: "free" | "strict";
    colors: string[];
  };
  timebase: 120;
  assets: PixelAsset[];
  timeline?: VideoTimeline;
}

export interface ProjectSummary {
  id: string;
  name: string;
  revision: number;
  canvas: ProjectManifest["canvas"];
  palette: ProjectManifest["palette"];
  timeline?: VideoTimeline;
  timebase: 120;
  assets: PixelAsset[];
}

export interface DrawPixel {
  x: number;
  y: number;
  color: string;
}
