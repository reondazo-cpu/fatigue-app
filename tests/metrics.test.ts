import { describe, it, expect } from 'vitest';
import { computeMetrics, hooperIndex, cmjDeviationPct } from '../src/core/metrics';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Checkin, Exercise, JumpTest, LiftSet, Session, Store } from '../src/core/types';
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

  it('同じ日に複数のCMJ測定があっても破綻しない（安定ソートで末尾の測定が最新扱いになる）', () => {
    const tests = [
      jt('2026-07-01', 60), jt('2026-07-10', 58),
      jt('2026-08-01', 50), jt('2026-08-01', 52),
    ];
    const result = cmjDeviationPct(tests, '2026-08-01');
    // 最新扱いは同日内で後ろに並ぶ 52。07-01 は直近30日窓(<30)から外れるため、
    // ベースラインは [58, 50] の中央値54。
    expect(result).not.toBeNull();
    expect(Number.isFinite(result)).toBe(true);
    expect(result).toBeCloseTo((52 / 54 - 1) * 100, 6);
  });

  it('過去の測定に最新と同じ高さの値が複数あっても、除外されるのは最新自身（参照）だけ', () => {
    const tests = [
      jt('2026-07-01', 60), jt('2026-07-10', 60),
      jt('2026-07-20', 55), jt('2026-07-30', 60),
    ];
    // もし値の一致(60 === 60)で誤って除外すると、ベースラインは [55] だけになり
    // 中央値55・乖離率+9.09%という誤った結果になってしまう。
    // 正しくは最新の参照だけを除外し、ベースラインは [60, 60, 55] の中央値60。
    expect(cmjDeviationPct(tests, '2026-07-30')).toBeCloseTo(0, 10);
  });
});

describe('lowerVlBaseline のゲーティング（56日未満は null、それ以降で成立）', () => {
  const exercises: Exercise[] = [
    { id: 'sq', name: 'バックスクワット', category: 'quad', isArchived: false },
  ];

  // rpe を null にして負荷(EWMA/monotony)を常に0に保ち、
  // 下肢ボリュームの助言だけが観測対象になるようにする。
  function liftDay(date: string, vl: number): { session: Session; sets: LiftSet[] } {
    const sessionId = crypto.randomUUID();
    const session: Session = {
      id: sessionId, date, type: 'lift_volume', durationMin: 60, rpe: null,
    };
    const sets: LiftSet[] = [
      { id: crypto.randomUUID(), sessionId, exerciseId: 'sq', setIndex: 0, weightKg: vl, reps: 1 },
    ];
    return { session, sets };
  }

  // 最後の7日間だけ大幅にボリュームを増やし（スパイク）、それ以前は一定(steadyVl)にする。
  function buildStore(totalDays: number, steadyVl: number, spikeVl: number): Store {
    const first = '2026-01-01';
    const sessions: Session[] = [];
    const liftSets: LiftSet[] = [];
    for (let i = 0; i < totalDays; i++) {
      const date = addDays(first, i);
      const vl = i >= totalDays - 7 ? spikeVl : steadyVl;
      const { session, sets } = liftDay(date, vl);
      sessions.push(session);
      liftSets.push(...sets);
    }
    return {
      version: 1, exercises, checkins: [], sessions, liftSets,
      jumpTests: [], overrides: [], settings: DEFAULT_SETTINGS,
    };
  }

  it('記録日数が56日未満なら、下肢ボリュームが急増しても lower_vl_high は出ない', () => {
    const totalDays = 40; // 経過日数(初日を1日目) = 40 < 56
    const st = buildStore(totalDays, 100, 5000);
    const today = addDays('2026-01-01', totalDays - 1);
    const out = computeMetrics(st, today);
    const last = out.at(-1)!;
    expect(last.advice.some((a) => a.key === 'lower_vl_high')).toBe(false);
  });

  it('記録日数が56日以上になるとベースラインが成立し、急増時に lower_vl_high が出る', () => {
    const totalDays = 90; // 経過日数(初日を1日目) = 90 >= 56
    const st = buildStore(totalDays, 100, 5000);
    const today = addDays('2026-01-01', totalDays - 1);
    const out = computeMetrics(st, today);
    const last = out.at(-1)!;
    expect(last.advice.some((a) => a.key === 'lower_vl_high')).toBe(true);
  });

  it('ちょうど56日目の境界：55日目はまだ出ず、56日目で出る', () => {
    const totalDays55 = 55; // 経過日数 = 55 < 56 -> ゲート閉
    const st55 = buildStore(totalDays55, 100, 5000);
    const today55 = addDays('2026-01-01', totalDays55 - 1);
    const out55 = computeMetrics(st55, today55);
    expect(out55.at(-1)!.advice.some((a) => a.key === 'lower_vl_high')).toBe(false);

    const totalDays56 = 56; // 経過日数 = 56 >= 56 -> ゲート開
    const st56 = buildStore(totalDays56, 100, 5000);
    const today56 = addDays('2026-01-01', totalDays56 - 1);
    const out56 = computeMetrics(st56, today56);
    expect(out56.at(-1)!.advice.some((a) => a.key === 'lower_vl_high')).toBe(true);
  });
});
