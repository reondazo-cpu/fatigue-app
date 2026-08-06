import { describe, it, expect } from 'vitest';
import { reallocateWeights, readinessScore, readinessStatus } from '../src/core/readiness';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { ReadinessInputs } from '../src/core/readiness';

const W = DEFAULT_SETTINGS.readinessWeights;

function absSum(w: { [k: string]: number }): number {
  return Object.values(w).reduce((a, b) => a + Math.abs(b), 0);
}

const allPresent: ReadinessInputs = {
  hooper: 0, sleepHours: 0, cmj: 0, acwrDeviation: 0, monotony: 0,
};

describe('reallocateWeights', () => {
  it('欠損がなければ元の重みをそのまま返す', () => {
    expect(reallocateWeights(W, allPresent)).toEqual(W);
  });

  it('CMJ 欠損時、0.25 を残り4項目に絶対値の比で配分する', () => {
    const out = reallocateWeights(W, { ...allPresent, cmj: null })!;
    expect(out.cmj).toBe(0);
    expect(out.hooper).toBeCloseTo(-0.40, 10);       // -(0.30 + 0.30*0.25/0.75)
    expect(out.sleepHours).toBeCloseTo(0.2666667, 6);
    expect(out.acwrDeviation).toBeCloseTo(-0.20, 10);
    expect(out.monotony).toBeCloseTo(-0.1333333, 6);
  });

  it('再配分後も絶対値合計が 1.00 になる', () => {
    for (const missing of ['cmj', 'monotony', 'acwrDeviation'] as const) {
      const out = reallocateWeights(W, { ...allPresent, [missing]: null })!;
      expect(absSum(out)).toBeCloseTo(1.0, 10);
    }
  });

  it('複数欠損でも絶対値合計が 1.00 で符号が保たれる', () => {
    const out = reallocateWeights(W, { ...allPresent, cmj: null, monotony: null })!;
    expect(absSum(out)).toBeCloseTo(1.0, 10);
    expect(out.hooper).toBeLessThan(0);
    expect(out.sleepHours).toBeGreaterThan(0);
  });

  it('全項目欠損なら null', () => {
    expect(reallocateWeights(W, {
      hooper: null, sleepHours: null, cmj: null, acwrDeviation: null, monotony: null,
    })).toBeNull();
  });

  it('測定がある項目の重みが全部 0 なら null（0 除算を作らない）', () => {
    // 設定画面の「すべての重みが 0 だとレディネスを計算できません」という
    // 検証と対になる分岐。presentAbs === 0 のまま割ると全項目が NaN になり、
    // readinessScore が NaN を返して画面に NaN が出る。
    const allZero = { hooper: 0, sleepHours: 0, cmj: 0, acwrDeviation: 0, monotony: 0 };
    expect(reallocateWeights(allZero, allPresent)).toBeNull();
    expect(readinessScore(allPresent, allZero)).toBeNull();

    // 測定がある項目「だけ」が 0 のときも同じ（欠損側に重みが残っていても救えない）
    const onlyCmjWeighted = {
      hooper: 0, sleepHours: 0, cmj: 0.9, acwrDeviation: 0, monotony: 0,
    };
    const cmjMissing: ReadinessInputs = { ...allPresent, cmj: null };
    expect(reallocateWeights(onlyCmjWeighted, cmjMissing)).toBeNull();
    expect(readinessScore(cmjMissing, onlyCmjWeighted)).toBeNull();

    // 逆に、測定がある項目に重みが1つでも残っていれば算出できる
    expect(reallocateWeights(onlyCmjWeighted, allPresent)).not.toBeNull();
  });

  it('入力の重みの合計が 1.00 でなくても出力は 1.00 になる', () => {
    // 全デフォルト重みを2倍（合計 2.00）
    const doubledWeights = {
      hooper: -0.60,
      sleepHours: 0.40,
      cmj: 0.50,
      acwrDeviation: -0.30,
      monotony: -0.20,
    };
    const out = reallocateWeights(doubledWeights, { ...allPresent, cmj: null })!;
    expect(absSum(out)).toBeCloseTo(1.0, 10);
    expect(out.hooper).toBeLessThan(0);
    expect(out.sleepHours).toBeGreaterThan(0);
    expect(out.cmj).toBe(0);
  });
});

describe('readinessScore', () => {
  it('すべて平均どおり（z=0）なら 50', () => {
    expect(readinessScore(allPresent, W)).toBeCloseTo(50, 10);
  });

  it('Hooper が高い（=調子が悪い）ほどスコアが下がる', () => {
    const bad = readinessScore({ ...allPresent, hooper: 2 }, W)!;
    expect(bad).toBeCloseTo(50 + 10 * (-0.30 * 2), 10); // 44
    expect(bad).toBeLessThan(50);
  });

  it('0〜100 にクランプする', () => {
    expect(readinessScore({ ...allPresent, hooper: -100 }, W)).toBe(100);
    expect(readinessScore({ ...allPresent, hooper: 100 }, W)).toBe(0);
  });

  it('全項目欠損なら null', () => {
    expect(readinessScore({
      hooper: null, sleepHours: null, cmj: null, acwrDeviation: null, monotony: null,
    }, W)).toBeNull();
  });
});

describe('readinessStatus', () => {
  it('境界値を仕様通りに分類する', () => {
    expect(readinessStatus(70).key).toBe('green');
    expect(readinessStatus(69).key).toBe('yellow');
    expect(readinessStatus(50).key).toBe('yellow');
    expect(readinessStatus(49).key).toBe('orange');
    expect(readinessStatus(35).key).toBe('orange');
    expect(readinessStatus(34).key).toBe('red');
  });

  it('色だけでなくテキストラベルを持つ', () => {
    expect(readinessStatus(80).label).toBe('Green');
    expect(readinessStatus(10).label).toBe('Red');
  });
});
