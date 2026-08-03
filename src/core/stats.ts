export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** 母標準偏差。Foster の Monotony 定義に合わせて n で割る。 */
export function sd(xs: number[]): number {
  if (xs.length === 0) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

/** 標本のばらつきが 0 のときは 0 を返す。毎日同じ値を入れても壊れないようにする。 */
export function zscore(x: number, sample: number[]): number {
  const s = sd(sample);
  if (s === 0) return 0;
  return (x - mean(sample)) / s;
}
