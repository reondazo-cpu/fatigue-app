import type { DayMetric } from '../core/metrics';
import { acwrBand } from '../core/ewma';

const W = 700;
const H = 330;
const PAD_L = 14;
const PAD_R = 14;

export type ChartGeom = {
  lineTop: number; lineBottom: number;
  barTop: number; barBottom: number;
  cx(i: number): number;
  yLine(v: number): number;
  yBar(v: number): number;
};

/**
 * 上段=急性/慢性、下段=日次負荷。x 軸だけ共有する。
 * 両方とも縦軸を 0 起点にしているため、上段では
 * 「急性の高さ ÷ 慢性の高さ = ACWR」が厳密に成立する。
 */
export function chartGeometry(days: DayMetric[], todayPending: boolean): ChartGeom {
  const lineTop = 18;
  const lineBottom = 190;
  const barTop = 220;
  const barBottom = 290;

  const n = Math.max(days.length, 1);
  const iw = (W - PAD_L - PAD_R) / n;

  const maxLine = Math.max(1, ...days.map((d) => Math.max(d.acute, d.chronic))) * 1.08;
  const maxBar = Math.max(1, ...days.map((d) => d.load)) * 1.08;

  return {
    lineTop, lineBottom, barTop, barBottom,
    cx: (i) => PAD_L + iw * i + iw / 2,
    yLine: (v) => lineBottom - (lineBottom - lineTop) * (v / maxLine),
    yBar: (v) => barBottom - (barBottom - barTop) * (v / maxBar),
  };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

export function renderChart(
  days: DayMetric[],
  opts: { pending: boolean; daysUntilBaseline: number | null },
): string {
  const g = chartGeometry(days, opts.pending);
  const n = days.length;
  const iw = (W - PAD_L - PAD_R) / Math.max(n, 1);
  const bw = iw * 0.56;

  const last = days.at(-1);
  const acwr = last?.acwr ?? null;
  const band = acwr === null ? null : acwrBand(acwr);
  const fill = band ? `var(--${band.color})` : 'var(--dim)';

  const label = acwr === null
    ? `直近${n}日の負荷。慢性負荷の基準を作成中です。`
    : `直近${n}日の負荷。ACWR ${acwr.toFixed(2)}、${band!.label}。`;

  const pa = days.map((d, i) => `${g.cx(i).toFixed(1)},${g.yLine(d.acute).toFixed(1)}`);
  const pc = days.map((d, i) => `${g.cx(i).toFixed(1)},${g.yLine(d.chronic).toFixed(1)}`);

  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;

  if (n > 0) {
    s += `<path class="gap" d="M${pa.join(' L')} L${[...pc].reverse().join(' L')} Z" `
      + `fill="${fill}" opacity=".2"/>`;
    s += `<polyline class="line chronic" points="${pc.join(' ')}" fill="none" `
      + `stroke="var(--dim)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    s += `<polyline class="line acute" points="${pa.join(' ')}" fill="none" `
      + `stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }

  if (opts.daysUntilBaseline !== null) {
    s += `<text x="${PAD_L}" y="${g.lineTop + 12}" fill="var(--faint)" `
      + `font-family="var(--font-mono)" font-size="11">基準を作成中 あと${opts.daysUntilBaseline}日</text>`;
  }

  s += `<text x="${PAD_L}" y="${g.barTop - 9}" fill="var(--faint)" `
    + `font-family="var(--font-mono)" font-size="9.5" letter-spacing=".1em">日次負荷 AU</text>`;

  days.forEach((d, i) => {
    const x = (g.cx(i) - bw / 2).toFixed(1);
    const w = bw.toFixed(1);
    if (opts.pending && i === n - 1) {
      s += `<rect class="bar pending" x="${x}" y="${g.barBottom - 15}" width="${w}" `
        + `height="15" rx="1" fill="none" stroke="var(--bar-today)" stroke-dasharray="2 2"/>`;
    } else if (d.load > 0) {
      const y = g.yBar(d.load);
      s += `<rect class="bar" data-date="${d.date}" x="${x}" y="${y.toFixed(1)}" width="${w}" `
        + `height="${(g.barBottom - y).toFixed(1)}" rx="1" fill="var(--bar)"/>`;
    } else {
      s += `<rect class="bar rest" data-date="${d.date}" x="${x}" y="${g.barBottom - 2}" `
        + `width="${w}" height="2" fill="var(--bar)" opacity=".5"/>`;
    }
  });

  // 棒の実寸（幅6.5px相当）は指のタップに対して細すぎる。日付ごとに透明な
  // 広いヒット領域を棒の上に重ねる。幅44pxは28列同時表示では物理的に
  // 出せないため、縦方向いっぱいに広げて当てやすくする（fill は none だと
  // ポインタイベントを受けないため transparent にする）。
  days.forEach((d, i) => {
    const x = (g.cx(i) - iw / 2).toFixed(1);
    s += `<rect class="hit" data-date="${d.date}" x="${x}" y="${g.lineTop.toFixed(1)}" `
      + `width="${iw.toFixed(1)}" height="${(g.barBottom - g.lineTop).toFixed(1)}" fill="transparent"/>`;
  });

  s += `<line x1="${PAD_L}" y1="${g.barBottom}" x2="${W - PAD_R}" y2="${g.barBottom}" `
    + `stroke="var(--edge)" stroke-width="1"/>`;
  s += `</svg>`;
  return s;
}
