import { describe, it, expect } from 'vitest';
import { ewmaSeries, acwrBand, LAMBDA_ACUTE, LAMBDA_CHRONIC } from '../src/core/ewma';

describe('ewmaSeries', () => {
  it('初期値 0 から始めて逐次更新する', () => {
    const out = ewmaSeries([100, 0, 200], LAMBDA_ACUTE);
    expect(out[0]).toBeCloseTo(25, 10);        // 100*0.25 + 0*0.75
    expect(out[1]).toBeCloseTo(18.75, 10);     // 0*0.25 + 25*0.75
    expect(out[2]).toBeCloseTo(64.0625, 10);   // 200*0.25 + 18.75*0.75
  });

  it('慢性は急性よりゆっくり立ち上がる', () => {
    const a = ewmaSeries([100, 100, 100], LAMBDA_ACUTE);
    const c = ewmaSeries([100, 100, 100], LAMBDA_CHRONIC);
    expect(a[2]!).toBeGreaterThan(c[2]!);
  });

  it('空配列は空配列を返す', () => {
    expect(ewmaSeries([], LAMBDA_ACUTE)).toEqual([]);
  });

  it('λ の定数値が仕様通り', () => {
    expect(LAMBDA_ACUTE).toBe(0.25);
    expect(LAMBDA_CHRONIC).toBe(0.069);
  });
});

describe('acwrBand', () => {
  it('境界値を仕様通りに分類する', () => {
    expect(acwrBand(0.79).key).toBe('low');
    expect(acwrBand(0.8).key).toBe('ok');      // 0.8 は適正に含む
    expect(acwrBand(1.3).key).toBe('ok');      // 1.3 は適正に含む
    expect(acwrBand(1.31).key).toBe('rising');
    expect(acwrBand(1.5).key).toBe('rising');  // 1.5 は「増加が速い」に含む
    expect(acwrBand(1.51).key).toBe('high');
  });

  it('色だけでなくテキストラベルを持つ', () => {
    expect(acwrBand(1.0)).toEqual({ key: 'ok', label: '適正', color: 'green' });
    expect(acwrBand(2.0)).toEqual({ key: 'high', label: '過負荷リスク', color: 'red' });
  });
});
