import type { PNG } from "pngjs";

export interface AnimationReview {
  frameCount: number;
  distinctFrames: number;
  duplicateAdjacentPairs: number[];
  averageChangedPercent: number;
  largeChangePairs: Array<{ fromFrame: number; toFrame: number; changedPercent: number }>;
  loopSeamChangedPercent: number | null;
  warnings: string[];
}

const LARGE_CHANGE_THRESHOLD_PERCENT = 25;

function changedPercent(left: PNG, right: PNG): number {
  if (left.width !== right.width || left.height !== right.height) return 100;
  let changed = 0;
  const pixels = left.width * left.height;
  for (let offset = 0; offset < left.data.length; offset += 4) {
    if (left.data[offset + 3] === 0 && right.data[offset + 3] === 0) continue;
    if (left.data[offset] !== right.data[offset]
      || left.data[offset + 1] !== right.data[offset + 1]
      || left.data[offset + 2] !== right.data[offset + 2]
      || left.data[offset + 3] !== right.data[offset + 3]) changed += 1;
  }
  return pixels === 0 ? 0 : changed / pixels * 100;
}

function fingerprint(image: PNG): string {
  let hash = 2166136261;
  for (const byte of image.data) hash = Math.imul(hash ^ byte, 16777619);
  return `${image.width}x${image.height}:${hash >>> 0}`;
}

export function reviewAnimation(images: PNG[], looping: boolean): AnimationReview {
  const fingerprints = images.map(fingerprint);
  const unique = new Set(fingerprints);
  const changed = images.slice(1).map((image, index) => changedPercent(images[index], image));
  const duplicateAdjacentPairs = changed.flatMap((percent, index) => percent === 0 ? [index + 1] : []);
  const largeChangePairs = changed.flatMap((percent, index) => percent > LARGE_CHANGE_THRESHOLD_PERCENT
    ? [{ fromFrame: index + 1, toFrame: index + 2, changedPercent: Number(percent.toFixed(1)) }]
    : []);
  const loopSeamChangedPercent = looping && images.length > 1
    ? changedPercent(images[images.length - 1], images[0])
    : null;
  const averageChangedPercent = changed.length
    ? changed.reduce((total, value) => total + value, 0) / changed.length
    : 0;
  const warnings: string[] = [];

  if (images.length < 2) warnings.push("Adicione ao menos dois quadros diferentes para mostrar movimento.");
  else if (unique.size === 1) warnings.push("Todos os quadros são visualmente idênticos; o movimento não aparece.");
  if (unique.size > 1 && averageChangedPercent < 1) {
    warnings.push("Poucos pixels mudam entre os quadros; confira se a ação continua legível no tamanho nativo.");
  }
  if (duplicateAdjacentPairs.length > 0 && unique.size > 1) {
    warnings.push(`Há ${duplicateAdjacentPairs.length} par(es) de quadros consecutivos idênticos; confira se as pausas são intencionais.`);
  }
  if (loopSeamChangedPercent !== null && loopSeamChangedPercent > 45) {
    warnings.push("A diferença entre o último e o primeiro quadro é grande; confira a emenda do loop.");
  }
  if (largeChangePairs.length > 0) {
    const examples = largeChangePairs.slice(0, 3)
      .map((pair) => `${pair.fromFrame}→${pair.toFrame} (${pair.changedPercent}%)`)
      .join(", ");
    warnings.push(`Há mudanças bruscas entre quadros (${examples}); confira se a pose ou o enquadramento salta sem intenção.`);
  }

  return {
    frameCount: images.length,
    distinctFrames: unique.size,
    duplicateAdjacentPairs,
    averageChangedPercent: Number(averageChangedPercent.toFixed(1)),
    largeChangePairs,
    loopSeamChangedPercent: loopSeamChangedPercent === null ? null : Number(loopSeamChangedPercent.toFixed(1)),
    warnings,
  };
}
