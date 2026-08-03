export const LAMBDA_ACUTE = 0.25;    // 2 / (7 + 1)
export const LAMBDA_CHRONIC = 0.069; // 2 / (28 + 1) を小数第3位で丸めた値

/** 各日の EWMA を返す。前日値 0 から開始する。 */
export function ewmaSeries(loads: number[], lambda: number): number[] {
  let prev = 0;
  return loads.map((load) => {
    prev = load * lambda + prev * (1 - lambda);
    return prev;
  });
}

export type AcwrBand = {
  key: 'low' | 'ok' | 'rising' | 'high';
  label: string;
  color: 'blue' | 'green' | 'yellow' | 'red';
};

export function acwrBand(acwr: number): AcwrBand {
  if (acwr < 0.8) return { key: 'low', label: '負荷不足', color: 'blue' };
  if (acwr <= 1.3) return { key: 'ok', label: '適正', color: 'green' };
  if (acwr <= 1.5) return { key: 'rising', label: '増加が速い', color: 'yellow' };
  return { key: 'high', label: '過負荷リスク', color: 'red' };
}
