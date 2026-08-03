import { mean, sd } from './stats';

/**
 * Foster の Monotony。直近7日の平均 / 母標準偏差。
 * 毎日同じくらいの負荷をかけ続けている状態を検出する。
 */
export function monotony(last7: number[]): number | null {
  if (last7.length !== 7) return null;
  const s = sd(last7);
  if (s === 0) return null;
  return mean(last7) / s;
}

export function strain(last7: number[]): number | null {
  const m = monotony(last7);
  if (m === null) return null;
  return last7.reduce((a, b) => a + b, 0) * m;
}
