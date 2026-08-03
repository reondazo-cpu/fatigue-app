import { describe, it, expect } from 'vitest';
import { monotony, strain } from '../src/core/monotony';

describe('monotony', () => {
  it('平均 / 母標準偏差 を返す', () => {
    // [200,0,200,0,200,0,200] → mean 800/7、母sd は mean/sqrt(4/3) の関係になる
    const m = monotony([200, 0, 200, 0, 200, 0, 200]);
    expect(m).toBeCloseTo(1.1547, 4);
  });

  it('7日すべて同値なら null（標準偏差 0）', () => {
    expect(monotony([300, 300, 300, 300, 300, 300, 300])).toBeNull();
  });

  it('全休の週も null', () => {
    expect(monotony([0, 0, 0, 0, 0, 0, 0])).toBeNull();
  });

  it('7日に満たなければ null', () => {
    expect(monotony([100, 200, 300])).toBeNull();
  });

  it('休養日を挟むと単調性が下がる', () => {
    const flat = monotony([300, 300, 300, 300, 300, 300, 299])!;
    const withRest = monotony([400, 400, 400, 0, 400, 400, 400])!;
    expect(withRest).toBeLessThan(flat);
  });
});

describe('strain', () => {
  it('週総負荷 × Monotony を返す', () => {
    const loads = [200, 0, 200, 0, 200, 0, 200];
    expect(strain(loads)).toBeCloseTo(800 * 1.1547, 2);
  });

  it('Monotony が null なら null', () => {
    expect(strain([300, 300, 300, 300, 300, 300, 300])).toBeNull();
  });
});
