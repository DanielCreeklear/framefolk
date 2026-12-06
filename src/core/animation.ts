import type { AnimationFrame, PlaybackMode } from "./types.js";

export function playbackFrames<T>(frames: T[], mode: PlaybackMode): T[] {
  if (mode === "once" || mode === "loop") return frames;
  const ordered = mode === "pingPongReverse" ? [...frames].reverse() : frames;
  if (ordered.length < 3) return ordered;
  return [...ordered, ...ordered.slice(1, -1).reverse()];
}

export function frameAtTick(frames: AnimationFrame[], ticks: number, mode: PlaybackMode): AnimationFrame {
  const sequence = playbackFrames(frames, mode);
  const duration = sequence.reduce((total, frame) => total + frame.durationTicks, 0);
  let position = Math.max(0, Math.floor(ticks));
  if (mode === "once") position = Math.min(position, duration - 1);
  else position %= duration;

  for (const frame of sequence) {
    if (position < frame.durationTicks) return frame;
    position -= frame.durationTicks;
  }
  return sequence[sequence.length - 1];
}
