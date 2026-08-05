import type { ExerciseCategory, ISODate, Store } from '../core/types';
import { computeMetrics } from '../core/metrics';
import { sessionLoad } from '../core/load';
import { CATEGORIES, volumeByCategory } from '../core/volume';

const CAT_LABELS: Record<ExerciseCategory, string> = {
  quad: '大腿四頭筋', hamstring: 'ハムストリング', glute: '臀部', calf: '下腿',
  upper_push: '上肢プッシュ', upper_pull: '上肢プル', core: '体幹',
  full: '全身', other: 'その他',
};

const BASKET_TYPES = new Set(['game', 'basketball', 'skill']);

export function renderWeek(store: Store, today: ISODate): string {
  const all = computeMetrics(store, today);
  if (all.length < 7) {
    return `<main class="screen" tabindex="-1">
      <h1 class="label">週次レビュー</h1>
      <div class="empty">
        <p class="empty-title">まだ1週間分のデータがありません</p>
        <p class="hint">あと${7 - all.length}日分の記録で週次の集計が出ます。</p>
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
  const basket = inWeek.filter((s) => BASKET_TYPES.has(s.type))
    .reduce((a, s) => a + sessionLoad(s, k), 0);
  const lift = total - basket;
  const basketPct = total > 0 ? Math.round((basket / total) * 100) : 0;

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

    <h2 class="label section">バスケ : ウエイト</h2>
    <div class="split" role="img"
      aria-label="週総負荷のうちバスケが${basketPct}パーセント、ウエイトが${100 - basketPct}パーセント">
      <i class="split-a" style="width:${basketPct}%"></i>
      <i class="split-b" style="width:${100 - basketPct}%"></i>
    </div>
    <p class="hint">バスケ ${basketPct}% (${Math.round(basket).toLocaleString()} AU) /
      ウエイト ${100 - basketPct}% (${Math.round(lift).toLocaleString()} AU)</p>

    <h2 class="label section">部位別ボリューム（前週比）</h2>
    ${bars || '<p class="hint">今週のウエイト記録はありません。</p>'}

    <h2 class="label section">ジャンプ回数</h2>
    <p class="hint">7日合計 約${jumps7}回（区分入力からの推定値）。
      粒度が粗いため推奨の判定には使っていません。</p>
  </main>`;
}
