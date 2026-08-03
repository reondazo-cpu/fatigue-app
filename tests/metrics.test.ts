import { describe, it, expect } from 'vitest';
import { computeMetrics, hooperIndex, cmjDeviationPct } from '../src/core/metrics';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Checkin, JumpTest, Session, Store } from '../src/core/types';
import { addDays } from '../src/core/dates';

function emptyStore(): Store {
  return {
    version: 1, exercises: [], checkins: [], sessions: [],
    liftSets: [], jumpTests: [], overrides: [], settings: DEFAULT_SETTINGS,
  };
}

function session(date: string, rpe: number, min: number): Session {
  return { id: crypto.randomUUID(), date, type: 'basketball', durationMin: min, rpe };
}

function checkin(date: string, v: 1|2|3|4|5|6|7, hours = 7): Checkin {
  return {
    id: crypto.randomUUID(), date,
    sleepQuality: v, stress: v, soreness: v, fatigue: v,
    sleepHours: hours, createdAt: `${date}T07:00:00`,
  };
}

describe('hooperIndex', () => {
  it('4項目の合計を返す', () => {
    expect(hooperIndex(checkin('2026-08-01', 3))).toBe(12);
  });
});

describe('computeMetrics', () => {
  it('記録がなければ空配列を返す', () => {
    expect(computeMetrics(emptyStore(), '2026-08-03')).toEqual([]);
  });

  it('最古の記録日から今日までの全日を返す（休養日を含む）', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    const out = computeMetrics(st, '2026-08-04');
    expect(out.map((d) => d.date)).toEqual(
      ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04'],
    );
    expect(out.map((d) => d.load)).toEqual([540, 0, 0, 0]);
  });

  it('28日未満は ACWR が null', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    const out = computeMetrics(st, addDays('2026-08-01', 26)); // 経過27日目
    expect(out.at(-1)!.acwr).toBeNull();
  });

  it('28日以上経つと ACWR が算出される', () => {
    const st = emptyStore();
    // 28日分、隔日で練習する
    st.sessions = Array.from({ length: 28 }, (_, i) =>
      i % 2 === 0 ? session(addDays('2026-07-01', i), 6, 90) : null,
    ).filter((s): s is Session => s !== null);
    const out = computeMetrics(st, addDays('2026-07-01', 27));
    const last = out.at(-1)!;
    expect(last.acwr).not.toBeNull();
    expect(last.acwr!).toBeGreaterThan(0);
    expect(last.acwr!).toBeCloseTo(last.acute / last.chronic, 10);
  });

  it('ACWR が null の日はレディネスも null', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    st.checkins = [checkin('2026-08-01', 3)];
    const out = computeMetrics(st, '2026-08-02');
    expect(out.at(-1)!.readiness).toBeNull();
  });

  it('係数を変えると過去分も再計算される', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    const before = computeMetrics(st, '2026-08-01')[0]!.load;
    st.settings = {
      ...DEFAULT_SETTINGS,
      typeCoefficients: { ...DEFAULT_SETTINGS.typeCoefficients, basketball: 2.0 },
    };
    const after = computeMetrics(st, '2026-08-01')[0]!.load;
    expect(before).toBe(540);
    expect(after).toBe(1080);
  });
});

describe('cmjDeviationPct', () => {
  const jt = (date: string, cm: number): JumpTest =>
    ({ id: crypto.randomUUID(), date, type: 'cmj', heightCm: cm });

  it('直近30日の中央値からの変化率を返す', () => {
    const tests = [jt('2026-07-10', 60), jt('2026-07-20', 60), jt('2026-07-30', 54)];
    expect(cmjDeviationPct(tests, '2026-07-30')).toBeCloseTo(-10, 10);
  });

  it('測定値を持ち越すが、14日を超えたら null に戻す', () => {
    const tests = [jt('2026-07-01', 60), jt('2026-07-10', 60), jt('2026-07-20', 54)];
    expect(cmjDeviationPct(tests, '2026-08-01')).toBeCloseTo(-10, 10); // 12日後は持ち越す
    expect(cmjDeviationPct(tests, '2026-08-05')).toBeNull();           // 16日後は無効
  });

  it('測定がなければ null', () => {
    expect(cmjDeviationPct([], '2026-08-01')).toBeNull();
  });
});
