import { describe, it, expect } from 'vitest';
import { sessionLoad, dailyLoadSeries } from '../src/core/load';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Session } from '../src/core/types';

const k = DEFAULT_SETTINGS.typeCoefficients;

function s(over: Partial<Session>): Session {
  return {
    id: 'x', date: '2026-08-01', type: 'basketball',
    durationMin: 90, rpe: 6, ...over,
  };
}

describe('sessionLoad', () => {
  it('k × RPE × 分 を返す', () => {
    expect(sessionLoad(s({ type: 'basketball', rpe: 6, durationMin: 90 }), k)).toBe(540);
    expect(sessionLoad(s({ type: 'game', rpe: 8, durationMin: 40 }), k)).toBeCloseTo(384, 10);
    expect(sessionLoad(s({ type: 'recovery', rpe: 2, durationMin: 30 }), k)).toBe(30);
  });

  it('RPE が null のセッションは 0 を返す', () => {
    expect(sessionLoad(s({ rpe: null, durationMin: 120 }), k)).toBe(0);
  });
});

describe('dailyLoadSeries', () => {
  it('同じ日の複数セッションを合算する', () => {
    const out = dailyLoadSeries(
      [s({ date: '2026-08-01', type: 'basketball', rpe: 6, durationMin: 90 }),
       s({ date: '2026-08-01', type: 'lift_heavy', rpe: 7, durationMin: 60 })],
      '2026-08-01', '2026-08-01', k,
    );
    expect(out).toEqual([{ date: '2026-08-01', load: 540 + 462 }]);
  });

  it('セッションのない日も負荷 0 の日として含める', () => {
    const out = dailyLoadSeries(
      [s({ date: '2026-08-03', rpe: 6, durationMin: 90 })],
      '2026-08-01', '2026-08-04', k,
    );
    expect(out.map((d) => d.date)).toEqual(
      ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04'],
    );
    expect(out.map((d) => d.load)).toEqual([0, 0, 540, 0]);
  });

  it('範囲外のセッションは無視する', () => {
    const out = dailyLoadSeries(
      [s({ date: '2026-07-20', rpe: 10, durationMin: 100 })],
      '2026-08-01', '2026-08-02', k,
    );
    expect(out.map((d) => d.load)).toEqual([0, 0]);
  });
});
