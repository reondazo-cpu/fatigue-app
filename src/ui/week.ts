import type { ExerciseCategory, ISODate, SessionType, Store } from '../core/types';
import { computeMetrics, MIN_DAYS_FOR_MONOTONY } from '../core/metrics';
import { sessionLoad } from '../core/load';
import { CATEGORIES, volumeByCategory } from '../core/volume';
import { LIFT_TYPES } from './session';

const CAT_LABELS: Record<ExerciseCategory, string> = {
  quad: '大腿四頭筋', hamstring: 'ハムストリング', glute: '臀部', calf: '下腿',
  upper_push: '上肢プッシュ', upper_pull: '上肢プル', core: '体幹',
  full: '全身', other: 'その他',
};

/**
 * バスケ系の種別。ウエイト系は session.ts の LIFT_TYPES を唯一の出典として
 * import する（ここで独自の一覧を持つと、7種別のうち conditioning と recovery が
 * 「ウエイト」に混ざる、といった取りこぼしが起きる。実際に起きていた）。
 * どちらにも属さない種別は「その他」として3つ目の区分にまとめる。
 */
const BASKET_TYPES: ReadonlySet<SessionType> = new Set<SessionType>([
  'game', 'basketball', 'skill',
]);

export function renderWeek(store: Store, today: ISODate): string {
  const all = computeMetrics(store, today);
  if (all.length < MIN_DAYS_FOR_MONOTONY) {
    return `<main class="screen" tabindex="-1">
      <h1 class="label">週次レビュー</h1>
      <div class="empty">
        <p class="empty-title">まだ1週間分のデータがありません</p>
        <p class="hint">あと${MIN_DAYS_FOR_MONOTONY - all.length}日分の記録で週次の集計が出ます。</p>
      </div>
    </main>`;
  }

  const week = all.slice(-7);
  // 前週比は前週が7日そろっているときだけ出す。all.length が8〜13の場合、
  // slice(-14, -7) は負インデックスが0にクランプされ7日未満の部分和になり、
  // 「今週7日 対 前週数日」という誤った比較になるため、前週は空配列にする。
  const prev = all.length >= 14 ? all.slice(-14, -7) : [];
  const total = week.reduce((a, d) => a + d.load, 0);
  const prevTotal = prev.reduce((a, d) => a + d.load, 0);
  const last = week.at(-1)!;

  const from = week[0]!.date;
  const inWeek = store.sessions.filter((s) => s.date >= from && s.date <= today);
  const k = store.settings.typeCoefficients;
  // sessionLoad を使う（未知の種別で係数が undefined になっても NaN にならない）。
  // これにより total（computeMetrics 由来）との整合も保証される。
  const sumLoad = (pred: (t: SessionType) => boolean) =>
    inWeek.filter((s) => pred(s.type)).reduce((a, s) => a + sessionLoad(s, k), 0);
  const basket = sumLoad((t) => BASKET_TYPES.has(t));
  const lift = sumLoad((t) => LIFT_TYPES.has(t));
  // 残余をその他にすることで3つの合計は必ず total と一致する。手編集 JSON 由来の
  // 未知の種別（load.ts が係数1.0で拾う）もここに入り、どこにも数えられない負荷が
  // 出ないようにする。
  const other = Math.max(0, total - basket - lift);
  // 「その他」を出すかどうかは残余の大小ではなく、その種別のセッションが
  // 実際に在るかで決める。total は computeMetrics 由来（日付ごとに集計してから
  // 日順に加算）、basket / lift は store.sessions の並び順で加算するため、
  // 同じ値の集合でも加算順が違い 1 ULP 程度の残余が残る。`other > 0` で
  // 判定すると、conditioning / recovery が1件も無い週でも見出し・aria-label・
  // ヒント文の3箇所が「その他 0%」という実在しない区分を告げてしまう
  // （再レビュアーの実測でランダムな週 20,000 件中 31件で発生）。
  const hasOther = inWeek.some((s) => !BASKET_TYPES.has(s.type) && !LIFT_TYPES.has(s.type));

  const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
  const basketPct = pct(basket);
  const otherPct = hasOther ? pct(other) : 0;
  // 丸め誤差は帯の幅がそろうようウエイト側で吸収する。その他が0のときは
  // otherPct も 0 なので、従来どおりの2分割（basketPct と 100-basketPct）になる。
  const liftPct = Math.max(0, 100 - basketPct - otherPct);

  const weekSessionIds = new Set(inWeek.map((s) => s.id));
  const weekSets = store.liftSets.filter((s) => weekSessionIds.has(s.sessionId));
  const byCat = volumeByCategory(weekSets, store.exercises);

  const prevFrom = prev[0]?.date ?? from;
  const prevIds = new Set(store.sessions
    .filter((s) => s.date >= prevFrom && s.date < from).map((s) => s.id));
  const prevByCat = volumeByCategory(
    store.liftSets.filter((s) => prevIds.has(s.sessionId)), store.exercises);

  const maxVl = Math.max(1, ...CATEGORIES.map((c) => byCat[c]));
  const bars = CATEGORIES.filter((c) => byCat[c] > 0 || prevByCat[c] > 0).map((c) => {
    const d = prevByCat[c] > 0 ? Math.round((byCat[c] / prevByCat[c] - 1) * 100) : null;
    return `<div class="vl-row">
      <span class="vl-name">${CAT_LABELS[c]}</span>
      <span class="vl-bar"><i style="width:${(byCat[c] / maxVl * 100).toFixed(1)}%"></i></span>
      <span class="num vl-val">${Math.round(byCat[c]).toLocaleString()}</span>
      <span class="num vl-delta">${d === null ? '' : `${d >= 0 ? '+' : ''}${d}%`}</span>
    </div>`;
  }).join('');

  // 区分の代表値。`??` は `+` より優先度が低いため、必ず括弧で括る。
  const JUMP_REPS = [15, 45, 80, 120];
  const jumps7 = inWeek.reduce(
    (a, s) => a + (s.jumpBand === undefined ? 0 : JUMP_REPS[s.jumpBand]!), 0);

  return `<main class="screen" tabindex="-1">
    <h1 class="label">週次レビュー</h1>
    <p class="hint">${from.slice(5)} 〜 ${today.slice(5)}</p>

    <div class="readouts standalone">
      <div class="ro"><span class="label">週総負荷</span>
        <span class="val num">${Math.round(total).toLocaleString()}<span class="unit"> AU</span></span>
        ${prevTotal > 0 ? `<span class="delta num">${
          total >= prevTotal ? '+' : ''}${Math.round((total / prevTotal - 1) * 100)}%</span>` : ''}
      </div>
      <div class="ro"><span class="label">Monotony</span>
        <span class="val num">${last.monotony === null ? '—' : last.monotony.toFixed(2)}</span>
        ${last.monotony !== null && last.monotony > 2
          ? '<span class="ro-tag" style="color:var(--yellow)">単調</span>' : ''}
      </div>
      <div class="ro"><span class="label">Strain</span>
        <span class="val num">${last.strain === null ? '—' : Math.round(last.strain).toLocaleString()}</span>
      </div>
    </div>

    <h2 class="label section">バスケ : ウエイト${hasOther ? ' : その他' : ''}</h2>
    <div class="split" role="img"
      aria-label="週総負荷のうちバスケが${basketPct}パーセント、ウエイトが${liftPct}パーセント${
        hasOther ? `、その他が${otherPct}パーセント` : ''}">
      <i class="split-a" style="width:${basketPct}%"></i>
      <i class="split-b" style="width:${liftPct}%"></i>
      ${hasOther ? `<i class="split-c" style="width:${otherPct}%"></i>` : ''}
    </div>
    <p class="hint">バスケ ${basketPct}% (${Math.round(basket).toLocaleString()} AU) /
      ウエイト ${liftPct}% (${Math.round(lift).toLocaleString()} AU)${hasOther
        ? ` / その他 ${otherPct}% (${Math.round(other).toLocaleString()} AU)`
        : ''}<br>
      バスケは実戦・バスケ練習・スキル練、ウエイトは高強度と中〜高レップ。${hasOther
        ? 'その他はコンディショニングとリカバリーです。'
        : ''}</p>

    <h2 class="label section">部位別ボリューム（前週比）</h2>
    ${bars || '<p class="hint">今週のウエイト記録はありません。</p>'}

    <h2 class="label section">ジャンプ回数</h2>
    <p class="hint">7日合計 約${jumps7}回（区分入力からの推定値）。
      粒度が粗いため推奨の判定には使っていません。</p>
  </main>`;
}
