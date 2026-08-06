import { describe, it, expect } from 'vitest';
import { chartGeometry, renderChart } from '../src/ui/chart';
import type { DayMetric } from '../src/core/metrics';

function day(over: Partial<DayMetric>): DayMetric {
  return {
    date: '2026-08-01', load: 500, acute: 400, chronic: 350, acwr: 400 / 350,
    monotony: 1.5, strain: 1000, hooperIndex: 12, readiness: 60,
    lowerVl7d: 0, advice: [], ...over,
  };
}

const days: DayMetric[] = Array.from({ length: 28 }, (_, i) =>
  day({ date: `2026-08-${String(i + 1).padStart(2, '0')}`, load: i % 3 === 0 ? 0 : 600 }),
);

describe('chartGeometry', () => {
  it('急性と慢性の「軸からの高さの比」が ACWR に一致する', () => {
    const g = chartGeometry(days, false);
    const last = days.at(-1)!;
    const hAcute = g.lineBottom - g.yLine(last.acute);
    const hChronic = g.lineBottom - g.yLine(last.chronic);
    expect(hAcute / hChronic).toBeCloseTo(last.acwr!, 10);
  });

  it('縦軸が 0 起点である（値 0 が軸上に来る）', () => {
    const g = chartGeometry(days, false);
    expect(g.yLine(0)).toBeCloseTo(g.lineBottom, 10);
    expect(g.yBar(0)).toBeCloseTo(g.barBottom, 10);
  });

  it('折れ線と棒は領域が重ならない', () => {
    const g = chartGeometry(days, false);
    expect(g.lineBottom).toBeLessThan(g.barTop);
  });

  it('全日が負荷 0 でも NaN を出さない', () => {
    const zero = days.map((d) => day({ ...d, load: 0, acute: 0, chronic: 0, acwr: null }));
    const g = chartGeometry(zero, false);
    expect(Number.isFinite(g.yLine(0))).toBe(true);
    expect(Number.isFinite(g.yBar(0))).toBe(true);
  });
});

describe('renderChart', () => {
  it('NaN を含まない SVG を返す', () => {
    const svg = renderChart(days, { pending: false, daysUntilBaseline: null });
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('NaN');
  });

  it('急性は実線、慢性は破線（色だけに頼らない）', () => {
    const svg = renderChart(days, { pending: false, daysUntilBaseline: null });
    expect(svg).toMatch(/class="line chronic"[^>]*stroke-dasharray/);
    expect(svg).not.toMatch(/class="line acute"[^>]*stroke-dasharray/);
  });

  it('28日未満は「基準を作成中」の文言を出す', () => {
    const svg = renderChart(days.slice(0, 10), { pending: false, daysUntilBaseline: 18 });
    expect(svg).toContain('基準を作成中');
    expect(svg).toContain('あと18日');
  });

  it('スクリーンリーダー向けの要約を持つ', () => {
    const svg = renderChart(days, { pending: false, daysUntilBaseline: null });
    expect(svg).toMatch(/role="img"/);
    expect(svg).toMatch(/aria-label="[^"]*ACWR/);
  });

  it('pending のとき、末日だけが破線の枠になり日付リンクを持たない', () => {
    // 当日はまだ記録が確定していないことを示す破線バー。この分岐を通さないと
    // 「当日だけ棒が実線で描かれる」退行に気づけない。
    const pending = renderChart(days, { pending: true, daysUntilBaseline: null });
    const normal = renderChart(days, { pending: false, daysUntilBaseline: null });

    expect(pending).toContain('class="bar pending"');
    expect(pending).toContain('stroke-dasharray="2 2"');
    expect((pending.match(/class="bar pending"/g) ?? []).length).toBe(1);
    expect(normal).not.toContain('class="bar pending"');

    // 破線バーは data-date を持たない（棒からの遷移対象にしない）ので、
    // 日付つきの棒がちょうど1本ぶん減る。透明なヒット領域は全日ぶん残る。
    const withDate = (s: string) => (s.match(/class="bar(?: rest)?" data-date/g) ?? []).length;
    expect(withDate(pending)).toBe(withDate(normal) - 1);
    expect((pending.match(/class="hit" data-date/g) ?? []).length).toBe(days.length);
    expect(pending).not.toContain('NaN');
  });

  it('データが空でも例外を投げない', () => {
    expect(() => renderChart([], { pending: false, daysUntilBaseline: 28 })).not.toThrow();
  });
});
