import { describe, it, expect } from 'vitest';
import { renderWeek } from '../src/ui/week';
import { emptyStore } from '../src/db/store';
import type { Session, SessionType, Store } from '../src/core/types';
import { addDays } from '../src/core/dates';

const FIRST = '2026-08-01';
const TODAY = addDays(FIRST, 6); // 7日ぶん揃った状態

function s(date: string, type: SessionType, rpe: number, min: number): Session {
  return { id: `${date}-${type}`, date, type, durationMin: min, rpe };
}

function storeWith(sessions: Session[]): Store {
  // 週の起点を必ず FIRST にするため、初日に必ず1件置く前提で組み立てる
  return { ...emptyStore(), sessions };
}

describe('renderWeek の「バスケ : ウエイト」分類', () => {
  it('コンディショニングとリカバリーは「ウエイト」に混ざらず「その他」になる', () => {
    // basketball: 1.0 × 5 × 100 = 500
    // lift_heavy: 1.1 × 5 × 100 = 550
    // conditioning: 0.9 × 5 × 100 = 450 / recovery: 0.5 × 5 × 100 = 250
    const st = storeWith([
      s(FIRST, 'basketball', 5, 100),
      s(addDays(FIRST, 1), 'lift_heavy', 5, 100),
      s(addDays(FIRST, 2), 'conditioning', 5, 100),
      s(addDays(FIRST, 3), 'recovery', 5, 100),
    ]);
    const html = renderWeek(st, TODAY);
    // 総負荷 1750 のうち バスケ 500 / ウエイト 550 / その他 700
    expect(html).toContain('バスケ 29% (500 AU)');
    expect(html).toContain('ウエイト 31% (550 AU)');
    expect(html).toContain('その他 40% (700 AU)');
    expect(html).toContain('バスケ : ウエイト : その他');
    expect(html).toContain('class="split-c"');
  });

  it('その他が0なら見出しも帯も従来どおりの2分割になる', () => {
    const st = storeWith([
      s(FIRST, 'basketball', 5, 100),  // 500
      s(addDays(FIRST, 1), 'lift_volume', 5, 100), // 1.0 × 500 = 500
    ]);
    const html = renderWeek(st, TODAY);
    expect(html).toContain('バスケ : ウエイト</h2>');
    expect(html).not.toContain('その他');
    expect(html).not.toContain('split-c');
    expect(html).toContain('バスケ 50% (500 AU)');
    expect(html).toContain('ウエイト 50% (500 AU)');
  });

  it('3区分の割合は必ず合計100%になる（帯の幅がそろう）', () => {
    const st = storeWith([
      s(FIRST, 'game', 7, 55),
      s(addDays(FIRST, 1), 'skill', 4, 35),
      s(addDays(FIRST, 2), 'lift_heavy', 8, 47),
      s(addDays(FIRST, 3), 'conditioning', 6, 23),
      s(addDays(FIRST, 4), 'recovery', 2, 41),
    ]);
    const html = renderWeek(st, TODAY);
    const widths = [...html.matchAll(/class="split-[abc]" style="width:(\d+)%"/g)]
      .map((m) => Number(m[1]));
    expect(widths).toHaveLength(3);
    expect(widths.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('renderWeek の部位別ボリューム表示', () => {
  it('カテゴリの日本語ラベルが CATEGORY_LABELS の文言で出る', () => {
    const st: Store = {
      ...emptyStore(),
      sessions: [s(FIRST, 'lift_heavy', 6, 60)],
      exercises: [{ id: 'sq', name: 'バックスクワット', category: 'quad', isArchived: false }],
      liftSets: [
        { id: 'l1', sessionId: `${FIRST}-lift_heavy`, exerciseId: 'sq', setIndex: 0, weightKg: 100, reps: 5 },
      ],
    };
    const html = renderWeek(st, TODAY);
    expect(html).toContain('大腿四頭筋');
  });
});
