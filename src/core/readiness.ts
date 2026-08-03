import type { ReadinessWeights } from './types';

/** 各値は「直近30日に対する Zスコア」。測定がない項目は null。 */
export type ReadinessInputs = {
  hooper: number | null;
  sleepHours: number | null;
  cmj: number | null;
  acwrDeviation: number | null;
  monotony: number | null;
};

const KEYS = ['hooper', 'sleepHours', 'cmj', 'acwrDeviation', 'monotony'] as const;

/**
 * 欠損した項目の重みを、残る項目に「重みの絶対値の比」で配分する。
 * 符号は元の重みのものを保ち、再配分後の絶対値合計は常に 1.00 になる。
 */
export function reallocateWeights(
  w: ReadinessWeights,
  z: ReadinessInputs,
): ReadinessWeights | null {
  const present = KEYS.filter((k) => z[k] !== null);
  if (present.length === 0) return null;

  const presentAbs = present.reduce((a, k) => a + Math.abs(w[k]), 0);
  if (presentAbs === 0) return null;
  const missingAbs = KEYS.reduce((a, k) => (z[k] === null ? a + Math.abs(w[k]) : a), 0);

  const out = {} as ReadinessWeights;
  for (const k of KEYS) {
    if (z[k] === null) {
      out[k] = 0;
    } else {
      const share = Math.abs(w[k]) / presentAbs;
      const magnitude = Math.abs(w[k]) + missingAbs * share;
      out[k] = Math.sign(w[k]) * magnitude;
    }
  }
  return out;
}

export function readinessScore(z: ReadinessInputs, w: ReadinessWeights): number | null {
  const weights = reallocateWeights(w, z);
  if (weights === null) return null;

  let raw = 0;
  for (const k of KEYS) {
    const v = z[k];
    if (v !== null) raw += weights[k] * v;
  }
  return Math.min(100, Math.max(0, 50 + 10 * raw));
}

export type ReadinessStatus = {
  key: 'green' | 'yellow' | 'orange' | 'red';
  label: string;
  color: 'green' | 'yellow' | 'orange' | 'red';
};

export function readinessStatus(r: number): ReadinessStatus {
  if (r >= 70) return { key: 'green', label: 'Green', color: 'green' };
  if (r >= 50) return { key: 'yellow', label: 'Yellow', color: 'yellow' };
  if (r >= 35) return { key: 'orange', label: 'Orange', color: 'orange' };
  return { key: 'red', label: 'Red', color: 'red' };
}
