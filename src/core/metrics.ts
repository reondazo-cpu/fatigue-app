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
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const latest = cmj.at(-1);
  if (!latest) return null;
  if (diffDays(latest.date, date) > CMJ_CARRY_DAYS) return null;

  const window = cmj.filter((j) => j !== latest && diffDays(j.date, date) < 30);
  const base = median(window.map((j) => j.heightCm));
  if (base === 0) return null;
  return (latest.heightCm / base - 1) * 100;
}

/**
 * 画面側（dashboard.ts / week.ts）が「あと何日で判定できるか」を出すために
 * 参照する境界。定数をここに閉じておかないと、画面ごとに独立した数字が
 * 直書きされて数え違いが混入する。
 */
export const MIN_DAYS_FOR_ACWR = 28;
export const MIN_DAYS_FOR_MONOTONY = 7;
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
  // history は computeMetrics の日ループが1日1要素ずつ日付順に push する。
  // 窓は「date から遡って Z_WINDOW 日」なので、末尾 Z_WINDOW 要素だけを
  // 候補にすれば窓に入りうる要素を必ず全部含む（それより前の要素は
  // diffDays >= Z_WINDOW で必ず落ちる）。履歴全体を走査すると記録日数の
  // 2乗のコストになるため、候補だけを先に絞る。判定条件そのものは
  // diffDays のまま変えない。
  const window = history
    .slice(-Z_WINDOW)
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

  // 「その日を終端とする7日窓の下肢ボリューム合計」を、日ごとに1度だけ求める。
  // 日次の lowerVl7d と、56日ベースラインの各要素はどちらもこの値なので、
  // 使い回せば毎日 56×7 回のマップ参照をやり直さずに済む。
  // 加算は eachDay(d-6, d) と同じく古い日から新しい日へ左から右に行い、
  // 窓が記録開始日より前へはみ出す部分は 0 として先頭に積む（元の実装が
  // `?? 0` で得ていた値と加算順まで一致するので、丸め結果も変わらない）。
  const lowerVlOfDay = days.map((d) => lowerVlByDate.get(d) ?? 0);
  const lowerVlSum7 = days.map((_, i) => {
    let sum = 0;
    for (let k = Math.max(0, i - 6); k <= i; k++) sum += lowerVlOfDay[k]!;
    return sum;
  });

  // 履歴を溜めながら1日ずつ進む。Zスコアは「その日までの直近30日」で計算する。
  const hooperHist: { date: ISODate; value: number | null }[] = [];
  const sleepHist: { date: ISODate; value: number | null }[] = [];
  const cmjHist: { date: ISODate; value: number | null }[] = [];
  const acwrDevHist: { date: ISODate; value: number | null }[] = [];
  const monoHist: { date: ISODate; value: number | null }[] = [];

  let acute = 0;
  let chronic = 0;
  const out: DayMetric[] = [];

  for (let i = 0; i < days.length; i++) {
    const date = days[i]!;
    const load = loadByDate.get(date) ?? 0;
    acute = load * LAMBDA_ACUTE + acute * (1 - LAMBDA_ACUTE);
    chronic = load * LAMBDA_CHRONIC + chronic * (1 - LAMBDA_CHRONIC);

    // 初日を1日目として数えた経過日数。「28日未満は null」を経過27日目と
    // 経過28日目の境界として扱う。このファイル内の経過日数の閾値判定は、
    // 0始まりの diffDays ではなく、すべてこの1始まりの値で統一する。
    const elapsedDaysInclusive = diffDays(first, date) + 1;
    const acwr = elapsedDaysInclusive >= MIN_DAYS_FOR_ACWR && chronic > 0 ? acute / chronic : null;

    const last7 = eachDay(addDays(date, -6), date).map((d) => loadByDate.get(d) ?? 0);
    const mono = elapsedDaysInclusive >= MIN_DAYS_FOR_MONOTONY ? monotony(last7) : null;
    const str = elapsedDaysInclusive >= MIN_DAYS_FOR_MONOTONY ? strain(last7) : null;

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

    const lowerVl7d = lowerVlSum7[i]!;
    // 各要素は「d を終端とする7日窓の合計」。d の7日窓が記録開始日(first)より
    // 前にはみ出す場合、存在しない日が ?? 0 で紛れ込み未成熟な部分和になってしまう
    // ため、7日窓が記録期間内に完全に収まる d だけを採用する
    // （56日ゲートが開いた直後は要素数が56より少なくなる）。
    // d は date から遡って55日分＝インデックス i-55〜i。`diffDays(first, d) >= 6`
    // はインデックスが6以上であることと同値なので、下限を 6 でクランプする
    // （i-55 が負になる分は first より前の日で、元の filter でも落ちていた）。
    const lowerVlHistory = lowerVlSum7.slice(Math.max(6, i - 55), i + 1);
    // 56日分の記録が揃うまでは十分な件数のベースラインを作れない。ACWR/レディネス
    // と同様に未成熟な期間は null にして lower_vl_high の誤検知を防ぐ
    // （advice.ts はそのまま null をスキップする）。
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
