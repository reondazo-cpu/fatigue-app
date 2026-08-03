import { describe, it, expect } from 'vitest';
import { generateAdvice } from '../src/core/advice';
import type { AdviceInput } from '../src/core/advice';

const none: AdviceInput = {
  cmjDeviationPct: null, readiness: null, acwr: null,
  monotony: null, soreness: null, lowerVl7d: null, lowerVlBaseline: null,
};

describe('generateAdvice', () => {
  it('何も該当しなければ「予定通り」1件だけ返す', () => {
    const out = generateAdvice({ ...none, readiness: 80, acwr: 1.0, monotony: 1.2, soreness: 2 });
    expect(out).toHaveLength(1);
    expect(out[0]!.key).toBe('as_planned');
    expect(out[0]!.severity).toBe('low');
  });

  it('該当があるとき「予定通り」は出さない', () => {
    const out = generateAdvice({ ...none, readiness: 45, acwr: 1.0 });
    expect(out.map((a) => a.key)).not.toContain('as_planned');
  });

  it('最大2件までしか返さない', () => {
    const out = generateAdvice({
      ...none, cmjDeviationPct: -12, readiness: 30, acwr: 1.8, monotony: 2.5, soreness: 7,
    });
    expect(out).toHaveLength(2);
  });

  it('優先度順に返す', () => {
    const out = generateAdvice({
      ...none, cmjDeviationPct: -12, readiness: 30, acwr: 1.8,
    });
    expect(out.map((a) => a.key)).toEqual(['cmj_drop', 'readiness_very_low']);
  });

  it('CMJ が -10% 以下で神経筋疲労の警告を出す', () => {
    expect(generateAdvice({ ...none, cmjDeviationPct: -10 })[0]!.key).toBe('cmj_drop');
    expect(generateAdvice({ ...none, cmjDeviationPct: -9.9 })[0]!.key).toBe('as_planned');
  });

  it('ACWR 1.5 超で負荷増加の警告を出す', () => {
    expect(generateAdvice({ ...none, acwr: 1.51 })[0]!.key).toBe('acwr_high');
    expect(generateAdvice({ ...none, acwr: 1.5 })[0]!.key).toBe('as_planned');
  });

  it('Monotony 2.0 超で休養日の提案を出す', () => {
    expect(generateAdvice({ ...none, monotony: 2.01 })[0]!.key).toBe('monotony_high');
    expect(generateAdvice({ ...none, monotony: 2.0 })[0]!.key).toBe('as_planned');
  });

  it('筋肉痛 6 以上で下肢ボリュームの削減を提案する', () => {
    expect(generateAdvice({ ...none, soreness: 6 })[0]!.key).toBe('soreness_high');
    expect(generateAdvice({ ...none, soreness: 5 })[0]!.key).toBe('as_planned');
  });

  it('下肢VLが基準比 +30% 超で注意を出す', () => {
    const over = generateAdvice({ ...none, lowerVl7d: 1310, lowerVlBaseline: 1000 });
    expect(over[0]!.key).toBe('lower_vl_high');
    const under = generateAdvice({ ...none, lowerVl7d: 1300, lowerVlBaseline: 1000 });
    expect(under[0]!.key).toBe('as_planned');
  });

  it('null の指標は判定をスキップする', () => {
    const out = generateAdvice(none);
    expect(out[0]!.key).toBe('as_planned');
  });

  it('すべての文面が断定的な傷害予測を含まない', () => {
    const out = generateAdvice({ ...none, acwr: 2.0 });
    expect(out[0]!.message).not.toMatch(/怪我|傷害|故障/);
  });

  it('readiness_very_low と readiness_low は排他的（readiness 20 では very_low だけ）', () => {
    const out = generateAdvice({ ...none, readiness: 20 });
    expect(out).toHaveLength(1);
    expect(out[0]!.key).toBe('readiness_very_low');
  });
});
