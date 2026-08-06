import type { ISODate, Store } from '../core/types';
import type { DayMetric } from '../core/metrics';
import { computeMetrics, MIN_DAYS_FOR_ACWR } from '../core/metrics';
import { acwrBand } from '../core/ewma';
import { readinessStatus } from '../core/readiness';
import { renderChart } from './chart';
import { weekdayJa, diffDays } from '../core/dates';

const WINDOW_DAYS = 28;

/**
 * 直近の renderDashboard が実際に描画に使った days（直近28日分）。
 *
 * computeMetrics は記録日数に比例して重くなるため、1回の描画で2度走らせない。
 * main.ts の render() は「renderScreen で HTML を作る → DOM に挿入する →
 * bindDashboard を呼ぶ」を同期で行うので、bindDashboard の直前に
 * renderDashboard が必ず実行されており、この控えは常にその描画のものになる。
 * WINDOW_DAYS を main.ts 側に重複させないためにも、ここから取り出す。
 */
let lastDays: DayMetric[] = [];

export function lastDashboardDays(): DayMetric[] {
  return lastDays;
}

export function renderDashboard(store: Store, today: ISODate): string {
  const all = computeMetrics(store, today);
  lastDays = all.slice(-WINDOW_DAYS);

  // 記録が1件もない場合の空状態
  if (all.length === 0) {
    return `<main class="screen" tabindex="-1">
      <div class="empty">
        <p class="empty-title">まだ記録がありません</p>
        <p class="hint">朝チェックインから始めると、その日を起点に負荷の推移が作られます。</p>
        <a class="btn primary tap" href="#/checkin">朝チェックインを始める</a>
      </div>
    </main>`;
  }

  const days = lastDays;
  const last = all.at(-1)!;
  // metrics.ts と同じ数え方（最古の記録日が1日目）。ここがずれると表示だけ1日食い違う。
  const recordedDays = diffDays(all[0]!.date, today) + 1;
  const daysUntilBaseline = recordedDays >= MIN_DAYS_FOR_ACWR
    ? null
    : MIN_DAYS_FOR_ACWR - recordedDays;
  const todayPending = last.load === 0;

  const chart = renderChart(days, { pending: todayPending, daysUntilBaseline });

  const verdict = last.acwr === null
    ? `<span class="dot" style="background:var(--dim)"></span>
       <span class="cap">データ蓄積中</span>
       <span class="why">${daysUntilBaseline !== null
         ? `あと${daysUntilBaseline}日で判定できます`
         : 'セッションを記録すると判定できます'}</span>`
    : (() => {
        const b = acwrBand(last.acwr);
        return `<span class="dot" style="background:var(--${b.color})"></span>
          <span class="num verdict-num">${last.acwr.toFixed(2)}</span>
          <span class="cap" style="color:var(--${b.color})">${b.label}</span>
          <span class="why">2本の線の開き = ACWR</span>`;
      })();

  const w7 = all.slice(-7).reduce((a, d) => a + d.load, 0);
  const w7prev = all.length >= 14 ? all.slice(-14, -7).reduce((a, d) => a + d.load, 0) : 0;
  const delta = w7prev > 0 ? Math.round((w7 / w7prev - 1) * 100) : null;

  const readinessCell = last.readiness === null
    ? `<span class="val">—</span>`
    : (() => {
        // 表示する数値と帯（Green/Yellow/Orange/Red）は必ず同じ値から決める。
        // 生値で帯を判定すると、49.6 を「50 / 100」と表示しながら Orange の帯
        // （閾値は50以上が Yellow）を出す、という食い違いが起きる。
        const shown = Math.round(last.readiness);
        const st = readinessStatus(shown);
        return `<span class="val num">${shown}<span class="unit">/100</span></span>
          <span class="ro-tag" style="color:var(--${st.color})">${st.label}</span>`;
      })();

  const checkin = store.checkins.find((c) => c.date === today);
  const sleepCell = checkin
    ? `<span class="val num">${checkin.sleepHours}<span class="unit">h</span> · ${checkin.soreness}<span class="unit">/7</span></span>`
    : `<span class="val">未入力</span>`;

  const advice = last.advice.map((a) => `
    <div class="adv ${a.severity}"><p>${a.message}</p></div>`).join('');

  // 未入力の促しは1行だけ。複数の催促は出さない。
  const missingRpe = store.sessions.some((s) => s.date === today && s.rpe === null);
  const nudge = !checkin
    ? '朝チェックインがまだです'
    : missingRpe ? '今日のセッションの RPE がまだです' : null;

  return `<main class="screen" tabindex="-1">
    <div class="top">
      <span class="wordmark">BASELINE</span>
      <span class="num today">${today.slice(5).replace('-', '/')} ${weekdayJa(today)}</span>
    </div>
    ${nudge ? `<div class="nudge"><span class="num k">未入力</span><span>${nudge}</span></div>` : ''}

    <section class="datum" aria-label="直近28日の負荷">
      <div class="datum-head">
        <span class="label">直近${days.length}日 / 負荷</span>
        <span class="legend">
          <span class="ac"><i></i>急性 7日</span><span class="ch"><i></i>慢性 28日</span>
        </span>
      </div>
      <div id="chart">${chart}</div>
      <div class="verdict">${verdict}</div>
      <div class="readouts">
        <div class="ro"><span class="label">レディネス</span>${readinessCell}</div>
        <div class="ro"><span class="label">7日負荷</span>
          <span class="val num">${w7.toLocaleString()}<span class="unit"> AU</span></span>
          ${delta === null ? '' : `<span class="delta num">${delta >= 0 ? '+' : ''}${delta}%</span>`}
        </div>
        <div class="ro"><span class="label">睡眠 / 筋肉痛</span>${sleepCell}</div>
      </div>
      <button class="btn-flat tap" id="toggle-table" aria-expanded="false">数値で見る</button>
      <div id="chart-table" hidden></div>
    </section>

    <div class="advice"><h2 class="label">今日の推奨</h2>${advice}</div>

    <div class="actions">
      <a class="btn tap ${checkin ? 'done' : ''}" href="#/checkin">
        ${checkin ? '朝チェックイン 済み' : '朝チェックイン'}</a>
      <a class="btn primary tap" href="#/record">セッションを記録</a>
    </div>

    <p class="foot">
      ACWR は傷害を予測する指標ではなく、負荷の変化率を見るための指標です。<br>
      本アプリの表示は医療的助言ではありません。
    </p>
  </main>`;
}

/**
 * グラフ単体はスクリーンリーダーで読めないため、数値テーブルへの切り替えを
 * 用意する。棒そのもののヒット領域は狭いため、chart.ts が日付ごとの透明な
 * rect.hit を棒の上に重ねている。ここでは `#chart rect[data-date]` を
 * 一括で拾うので、棒と透明矩形の両方にハンドラが付くが、同じ日付へ遷移する
 * ので問題ない。幅は28列を同時表示する都合で約13pxが上限（44pxは物理的に
 * 不可能）なので高さ方向で当てやすくしており、各日の値は数値テーブルから
 * 等価に取得できる。
 */
export function bindDashboard(root: HTMLElement, store: Store, days: DayMetric[]): void {
  const toggle = root.querySelector<HTMLButtonElement>('#toggle-table');
  const table = root.querySelector<HTMLElement>('#chart-table');
  if (toggle && table) {
    toggle.addEventListener('click', () => {
      const open = table.hidden;
      table.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'グラフで見る' : '数値で見る';
      if (open && table.childElementCount === 0) {
        table.innerHTML = `<table class="data">
          <caption class="sr-only">直近${days.length}日の日次負荷と急性・慢性負荷</caption>
          <thead><tr><th scope="col">日付</th><th scope="col">日次負荷</th>
            <th scope="col">急性</th><th scope="col">慢性</th><th scope="col">ACWR</th></tr></thead>
          <tbody>${days.map((d) => `<tr>
            <th scope="row">${d.date.slice(5)}</th>
            <td class="num">${Math.round(d.load)}</td>
            <td class="num">${Math.round(d.acute)}</td>
            <td class="num">${Math.round(d.chronic)}</td>
            <td class="num">${d.acwr === null ? '—' : d.acwr.toFixed(2)}</td>
          </tr>`).join('')}</tbody></table>`;
      }
    });
  }

  // 棒をタップするとその日の内訳を出す
  root.querySelectorAll<SVGRectElement>('#chart rect[data-date]').forEach((rect) => {
    rect.style.cursor = 'pointer';
    rect.addEventListener('click', () => {
      const date = rect.dataset.date!;
      location.hash = `#/history/${date}`;
    });
  });
}
