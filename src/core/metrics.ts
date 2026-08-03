import type { Checkin, ISODate, JumpTest, Store } from './types';
import { addDays, diffDays, eachDay } from './dates';
import { dailyLoadSeries } from './load';
import { LAMBDA_ACUTE, LAMBDA_CHRONIC } from './ewma';
import { monotony, strain } from './monotony';
import { median, zscore } from './stats';
import { readinessScore } from './readiness';
import type { ReadinessInputs } from './readiness';
import { generateAdvice } from './advice';
import type { Advice } from './advice';
import { lowerBodyVolume, volumeByCategory } from './volume';

export type DayMetric = {
  date: ISODate;
  load: number;
  acute: number;
  chronic: number;
  acwr: number | null;
  monotony: number | null;
  strain: number | null;
  hooperIndex: number | null;
  readiness: number | null;
  lowerVl7d: number;
  advice: Advice[];
};

export function hooperIndex(c: Checkin): number {
  return c.sleepQuality + c.stress + c.soreness + c.fatigue;
}

const CMJ_CARRY_DAYS = 14;

/** 直近の CMJ 測定値が、直近30日の中央値から何%外れているか。 */
export function cmjDeviationPct(jumpTests: JumpTest[], date: ISODate): number | null {
  const cmj = jumpTests
    .filter((j) => j.type === 'cmj' && diffDays(j.date, date) >= 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = cmj.at(-1);
  if (!latest) return null;
  if (diffDays(latest.date, date) > CMJ_CARRY_DAYS) return null;

  const window = cmj.filter((j) => j !== latest && diffDays(j.date, date) < 30);
  const base = median(window.map((j) => j.heightCm));
  if (base === 0) return null;
  return (latest.heightCm / base - 1) * 100;
}

const MIN_DAYS_FOR_ACWR = 28;
const Z_WINDOW = 30;
const MIN_SAMPLES_FOR_Z = 10;
const MIN_DAYS_FOR_LOWER_VL_BASELINE = 56;

/** 直近 Z_WINDOW 日の値を集める。サンプルが足りなければ null を返す。 */
function zOf(
  history: { date: ISODate; value: number | null }[],
  date: ISODate,
  current: number | null,
): number | null {
  if (current === null) return null;
  const window = history
    .filter((h) => h.value !== null && diffDays(h.date, date) >= 0 && diffDays(h.date, date) < Z_WINDOW)
    .map((h) => h.value!);
  if (window.length < MIN_SAMPLES_FOR_Z) return null;
  return zscore(current, window);
}

export function computeMetrics(store: Store, today: ISODate): DayMetric[] {
  const dates = [
    ...store.sessions.map((s) => s.date),
    ...store.checkins.map((c) => c.date),
    ...store.jumpTests.map((j) => j.date),
  ].sort();
  const first = dates[0];
  if (!first) return [];

  const days = eachDay(first, today);
  const loads = dailyLoadSeries(store.sessions, first, today, store.settings.typeCoefficients);
  const loadByDate = new Map(loads.map((l) => [l.date, l.load]));

  const checkinByDate = new Map(store.checkins.map((c) => [c.date, c]));
  const setsBySession = new Map<string, typeof store.liftSets>();
  for (const set of store.liftSets) {
    const arr = setsBySession.get(set.sessionId) ?? [];
    arr.push(set);
    setsBySession.set(set.sessionId, arr);
  }
  const lowerVlByDate = new Map<ISODate, number>();
  for (const s of store.sessions) {
    const sets = setsBySession.get(s.id) ?? [];
    if (sets.length === 0) continue;
    const vl = lowerBodyVolume(volumeByCategory(sets, store.exercises));
    lowerVlByDate.set(s.date, (lowerVlByDate.get(s.date) ?? 0) + vl);
  }

  // 履歴を溜めながら1日ずつ進む。Zスコアは「その日までの直近30日」で計算する。
  const hooperHist: { date: ISODate; value: number | null }[] = [];
  const sleepHist: { date: ISODate; value: number | null }[] = [];
  const cmjHist: { date: ISODate; value: number | null }[] = [];
  const acwrDevHist: { date: ISODate; value: number | null }[] = [];
  const monoHist: { date: ISODate; value: number | null }[] = [];

  let acute = 0;
  let chronic = 0;
  const out: DayMetric[] = [];

  for (const date of days) {
    const load = loadByDate.get(date) ?? 0;
    acute = load * LAMBDA_ACUTE + acute * (1 - LAMBDA_ACUTE);
    chronic = load * LAMBDA_CHRONIC + chronic * (1 - LAMBDA_CHRONIC);

    const elapsed = diffDays(first, date);
    // 初日を1日目として数えた経過日数。「28日未満は null」を経過27日目(diffDays=26)と
    // 経過28日目(diffDays=27)の境界として扱う。
    const elapsedDaysInclusive = elapsed + 1;
    const acwr = elapsedDaysInclusive >= MIN_DAYS_FOR_ACWR && chronic > 0 ? acute / chronic : null;

    const last7 = eachDay(addDays(date, -6), date).map((d) => loadByDate.get(d) ?? 0);
    const mono = elapsed >= 6 ? monotony(last7) : null;
    const str = elapsed >= 6 ? strain(last7) : null;

    const checkin = checkinByDate.get(date);
    const hooper = checkin ? hooperIndex(checkin) : null;
    const sleep = checkin ? checkin.sleepHours : null;
    const cmjDev = cmjDeviationPct(store.jumpTests, date);
    const acwrDev = acwr === null ? null : Math.abs(acwr - 1.0);

    hooperHist.push({ date, value: hooper });
    sleepHist.push({ date, value: sleep });
    cmjHist.push({ date, value: cmjDev });
    acwrDevHist.push({ date, value: acwrDev });
    monoHist.push({ date, value: mono });

    const z: ReadinessInputs = {
      hooper: zOf(hooperHist, date, hooper),
      sleepHours: zOf(sleepHist, date, sleep),
      cmj: zOf(cmjHist, date, cmjDev),
      acwrDeviation: zOf(acwrDevHist, date, acwrDev),
      monotony: zOf(monoHist, date, mono),
    };
    // ACWR が確立していない期間はレディネスも出さない
    const readiness = acwr === null ? null : readinessScore(z, store.settings.readinessWeights);

    const lowerVl7d = eachDay(addDays(date, -6), date)
      .reduce((a, d) => a + (lowerVlByDate.get(d) ?? 0), 0);
    const lowerVlHistory = eachDay(addDays(date, -55), date)
      .map((d) => eachDay(addDays(d, -6), d).reduce((a, x) => a + (lowerVlByDate.get(x) ?? 0), 0));
    // 56日分の記録が揃うまでは、実記録のない日が0としてベースラインに混ざり
    // 中央値を不当に低く見せてしまう。ACWR/レディネスと同様に未成熟な期間は
    // null にして lower_vl_high の誤検知を防ぐ（advice.ts はそのまま null をスキップする）。
    const lowerVlBaseline = elapsedDaysInclusive >= MIN_DAYS_FOR_LOWER_VL_BASELINE
      ? median(lowerVlHistory)
      : null;

    const advice = generateAdvice({
      cmjDeviationPct: cmjDev,
      readiness,
      acwr,
      monotony: mono,
      soreness: checkin ? checkin.soreness : null,
      lowerVl7d,
      lowerVlBaseline,
    });

    out.push({
      date, load, acute, chronic, acwr,
      monotony: mono, strain: str,
      hooperIndex: hooper, readiness, lowerVl7d, advice,
    });
  }
  return out;
}
