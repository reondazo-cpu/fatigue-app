import { describe, it, expect } from 'vitest';
import { renderCheckin } from '../src/ui/checkin';
import { emptyStore } from '../src/db/store';
import type { Checkin, Store } from '../src/core/types';

function makeCheckin(overrides: Partial<Checkin> & Pick<Checkin, 'date'>): Checkin {
  return {
    id: `id-${overrides.date}`,
    sleepQuality: 5, stress: 5, soreness: 5, fatigue: 5, sleepHours: 6.5,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('renderCheckin', () => {
  it('4本のスライダーと睡眠時間の±ボタン、保存ボタンを含む', () => {
    const html = renderCheckin(emptyStore(), '2026-08-05');

    expect(html).toContain('id="ci-sleepQuality"');
    expect(html).toContain('id="ci-stress"');
    expect(html).toContain('id="ci-soreness"');
    expect(html).toContain('id="ci-fatigue"');
    expect((html.match(/type="range"/g) ?? []).length).toBe(4);

    expect(html).toContain('data-step="-0.5"');
    expect(html).toContain('data-step="0.5"');
    expect(html).toContain('id="ci-hours"');

    expect(html).toContain('id="checkin-form"');
    expect(html).toContain('type="submit"');
  });

  it('スライダーは min=1 / max=7 で、ヒントとaria-describedbyを持つ', () => {
    const html = renderCheckin(emptyStore(), '2026-08-05');
    expect(html).toContain('min="1" max="7"');
    expect(html).toContain('aria-describedby="ci-sleepQuality-hint"');
    expect(html).toContain('id="ci-sleepQuality-hint"');
  });

  it('タッチ目標のボタン（±・保存）は tap クラスを持つ', () => {
    const html = renderCheckin(emptyStore(), '2026-08-05');
    expect(html).toContain('class="tap" data-step="-0.5"');
    expect(html).toContain('class="tap" data-step="0.5"');
    expect(html).toContain('class="btn primary tap"');
  });

  it('チェックインが1件もなければ初期値は中央値4・睡眠7時間になる', () => {
    const html = renderCheckin(emptyStore(), '2026-08-05');
    expect(html).toContain('id="ci-sleepQuality-out">4<');
    expect(html).toContain('id="ci-stress-out">4<');
    expect(html).toContain('id="ci-soreness-out">4<');
    expect(html).toContain('id="ci-fatigue-out">4<');
    expect(html).toContain('id="ci-hours-out">7<');
    expect(html).toContain('value="7"');
  });

  it('過去のチェックインがあれば、その値を新しい日付の初期値として使う', () => {
    const store: Store = {
      ...emptyStore(),
      checkins: [makeCheckin({ date: '2026-08-03', sleepQuality: 2, sleepHours: 8 })],
    };
    const html = renderCheckin(store, '2026-08-05');
    expect(html).toContain('id="ci-sleepQuality-out">2<');
    expect(html).toContain('id="ci-hours-out">8<');
  });

  it('複数の過去チェックインがあれば、日付が最も新しいものを初期値にする', () => {
    const store: Store = {
      ...emptyStore(),
      checkins: [
        makeCheckin({ date: '2026-08-01', sleepQuality: 1 }),
        makeCheckin({ date: '2026-08-04', sleepQuality: 6 }),
      ],
    };
    const html = renderCheckin(store, '2026-08-05');
    expect(html).toContain('id="ci-sleepQuality-out">6<');
  });

  it('指定した日付に既にチェックインがあれば、その値をそのまま表示する（前回値ではない）', () => {
    const store: Store = {
      ...emptyStore(),
      checkins: [
        makeCheckin({ date: '2026-08-04', sleepQuality: 6 }),
        makeCheckin({ date: '2026-08-05', sleepQuality: 3, sleepHours: 5 }),
      ],
    };
    const html = renderCheckin(store, '2026-08-05');
    expect(html).toContain('id="ci-sleepQuality-out">3<');
    expect(html).toContain('id="ci-hours-out">5<');
  });
});
