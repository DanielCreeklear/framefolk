export function sceneOpacity(
  localTick: number,
  sceneDurationTicks: number,
  ticksPerFrame: number,
  fadeInTicks: number,
  fadeOutTicks: number,
): number {
  const effectiveFadeIn = Math.min(fadeInTicks, sceneDurationTicks / 2);
  const effectiveFadeOut = Math.min(fadeOutTicks, sceneDurationTicks / 2);
  const fadeIn = effectiveFadeIn > 0
    ? Math.min(1, Math.max(0, localTick) / Math.max(ticksPerFrame, effectiveFadeIn - ticksPerFrame))
    : 1;
  const fadeOut = effectiveFadeOut > 0
    ? Math.max(0, Math.min(1, (sceneDurationTicks - localTick - ticksPerFrame) / Math.max(ticksPerFrame, effectiveFadeOut - ticksPerFrame)))
    : 1;
  return Math.min(fadeIn, fadeOut);
}
