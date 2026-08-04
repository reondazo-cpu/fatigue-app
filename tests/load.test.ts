import { describe, it, expect } from 'vitest';
import { sessionLoad, dailyLoadSeries } from '../src/core/load';
import { computeMetrics } from '../src/core/metrics';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Session, SessionType } from '../src/core/types';
import { emptyStore } from '../src/db/store';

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

  it('typeCoefficients に存在しない未知の種別でも NaN を返さず、係数 1.0 として扱う', () => {
    const unknown = s({ type: '存在しない種別' as SessionType, rpe: 8, durationMin: 40 });
    const load = sessionLoad(unknown, k);
    expect(Number.isFinite(load)).toBe(true);
    expect(load).toBe(1.0 * 8 * 40);
  });

  it('rpe が非数値（NaN/Infinity）でも NaN を返さず 0 として扱う（公開関数として単体で成立させる）', () => {
    // normalizeStore を経由しない呼び出し（直接構築された Session 等）でも
    // sessionLoad 単体で有限数を保証する。rpe: number | null が正しい型だが、
    // 実行時に NaN や Infinity が紛れ込んでも安全に倒す。
    expect(sessionLoad(s({ rpe: NaN, durationMin: 90 }), k)).toBe(0);
    expect(sessionLoad(s({ rpe: Infinity, durationMin: 90 }), k)).toBe(0);
  });

  it('durationMin が非数値（NaN/Infinity）でも NaN を返さず 0 として扱う', () => {
    expect(sessionLoad(s({ rpe: 6, durationMin: NaN }), k)).toBe(0);
    expect(sessionLoad(s({ rpe: 6, durationMin: Infinity }), k)).toBe(0);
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

  it('未知の種別のセッションが混ざっても、全日の負荷が有限数のままになる（NaN 伝染を防ぐ）', () => {
    const out = dailyLoadSeries(
      [
        s({ date: '2026-08-01', type: 'basketball', rpe: 6, durationMin: 90 }),
        s({ date: '2026-08-02', type: '存在しない種別' as SessionType, rpe: 8, durationMin: 40 }),
        s({ date: '2026-08-03', type: 'lift_heavy', rpe: 7, durationMin: 60 }),
      ],
      '2026-08-01', '2026-08-03', k,
    );
    expect(out.every((d) => Number.isFinite(d.load))).toBe(true);
  });
});

describe('未知のセッション種別が readiness/ACWR を永久破壊しないこと（統合テスト）', () => {
  it('未知の type を含むストアを computeMetrics に通しても、以後の acwr が NaN 由来の null で固定されない', () => {
    const store = emptyStore();
    // MIN_DAYS_FOR_ACWR(28日) を跨いで十分な日数のセッションを積む。
    // 20日目に手編集された JSON にありがちな「存在しない種別」を混入させる。
    for (let i = 1; i <= 35; i++) {
      const day = `2026-07-${String(i).padStart(2, '0')}`;
      const isJuly = i <= 31;
      const date = isJuly ? day : `2026-08-${String(i - 31).padStart(2, '0')}`;
      const type: SessionType = i === 20 ? ('存在しない種別' as SessionType) : 'basketball';
      store.sessions.push({
        id: `s${i}`, date, type, durationMin: 60, rpe: 6,
      });
    }
    const metrics = computeMetrics(store, '2026-08-04');
    const last = metrics.at(-1);
    expect(last).toBeDefined();
    // 修正前は 20日目に NaN が発生し、EWMA を通じて以後すべての日の
    // acute/chronic が NaN のまま伝播し、chronic > 0 が常に false になるため
    // acwr がエラーも警告もなく永久に null になる。
    expect(last!.acwr).not.toBeNull();
    expect(Number.isFinite(last!.acwr as number)).toBe(true);
  });
});
