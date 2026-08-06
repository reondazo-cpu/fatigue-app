import { describe, it, expect } from 'vitest';
import {
  renderSessionPicker, renderBasketForm, renderLiftForm, renderSetRows,
  lastSetsFor, isLiftType, isValidSessionType, normalizeExerciseName,
} from '../src/ui/session';
import { emptyStore } from '../src/db/store';
import { CATEGORIES } from '../src/core/volume';
import type { LiftSet, Session, SessionType, Store } from '../src/core/types';

const ALL_TYPES: SessionType[] = [
  'game', 'basketball', 'skill', 'lift_heavy', 'lift_volume', 'conditioning', 'recovery',
];

function makeSession(over: Partial<Session> & Pick<Session, 'id' | 'date'>): Session {
  return { type: 'lift_heavy', durationMin: 60, rpe: null, ...over };
}

function makeSet(over: Partial<LiftSet> & Pick<LiftSet, 'id' | 'sessionId' | 'exerciseId' | 'setIndex'>): LiftSet {
  return { weightKg: 0, reps: 0, ...over };
}

describe('renderSessionPicker', () => {
  it('7種別すべてを一覧表示し、それぞれ #/record/{type} へのリンクを持つ', () => {
    const html = renderSessionPicker(emptyStore());
    for (const t of ALL_TYPES) {
      expect(html).toContain(`href="#/record/${t}"`);
    }
    expect((html.match(/class="type-item tap"/g) ?? []).length).toBe(7);
  });

  it('種別ごとの補正係数を ×N.N 形式で表示する', () => {
    const store = emptyStore();
    const html = renderSessionPicker(store);
    for (const t of ALL_TYPES) {
      const coef = store.settings.typeCoefficients[t].toFixed(1);
      expect(html).toContain(`×${coef}`);
    }
  });
});

describe('renderBasketForm', () => {
  it('練習時間・RPE・ジャンプ回数・接触の多さ・保存ボタンを含む', () => {
    const html = renderBasketForm(emptyStore(), '2026-08-05', 'basketball');
    expect(html).toContain('id="session-form"');
    expect(html).toContain('data-type="basketball"');
    expect(html).toContain('data-date="2026-08-05"');
    expect(html).toContain('id="s-min"');
    expect(html).toContain('class="rpe-grid"');
    expect((html.match(/name="jump"/g) ?? []).length).toBe(4);
    expect((html.match(/name="contact"/g) ?? []).length).toBe(3);
    expect(html).toContain('type="submit"');
  });

  it('時間入力は type="text" / inputmode="numeric"（type="number" は使わない）', () => {
    const html = renderBasketForm(emptyStore(), '2026-08-05', 'game');
    expect(html).toContain('id="s-min" type="text" inputmode="numeric"');
  });

  it('接触の多さは「通常」が既定で選択されている', () => {
    const html = renderBasketForm(emptyStore(), '2026-08-05', 'game');
    expect(html).toMatch(/name="contact" value="1"\s+checked/);
    expect(html).not.toMatch(/name="contact" value="0"\s+checked/);
    expect(html).not.toMatch(/name="contact" value="2"\s+checked/);
  });

  it('RPE は未選択の状態で描画される（空のまま保存できる）', () => {
    const html = renderBasketForm(emptyStore(), '2026-08-05', 'game');
    expect(html).toContain('未選択');
  });
});

describe('renderLiftForm', () => {
  it('練習時間・種目選択・セット行・RPE・保存ボタンを含む', () => {
    const html = renderLiftForm(emptyStore(), '2026-08-05', 'lift_heavy');
    expect(html).toContain('id="session-form"');
    expect(html).toContain('data-type="lift_heavy"');
    expect(html).toContain('data-date="2026-08-05"');
    expect(html).toContain('id="l-min"');
    expect(html).toContain('id="l-exercise"');
    expect(html).toContain('class="set-rows"');
    expect(html).toContain('class="rpe-grid"');
    expect(html).toContain('type="submit"');
  });

  it('プリセット種目すべてが選択肢に出る', () => {
    const store = emptyStore();
    const html = renderLiftForm(store, '2026-08-05', 'lift_volume');
    for (const ex of store.exercises) {
      expect(html).toContain(`<option value="${ex.id}">${ex.name}</option>`);
    }
  });

  it('種目に前回記録がなければ、重量0・レップ0の初期行が1つ出る', () => {
    const store = emptyStore();
    const html = renderLiftForm(store, '2026-08-05', 'lift_heavy');
    expect(html).toContain('id="w-0"');
    expect(html).toContain('value="0"');
    expect(html).toContain('この種目は初回です。');
  });

  it('数値入力は type="number" を使わない', () => {
    const html = renderLiftForm(emptyStore(), '2026-08-05', 'lift_heavy');
    expect(html).not.toContain('type="number"');
  });
});

describe('renderLiftForm（種目の追加UI）', () => {
  it('種目追加トグルと、閉じた状態の追加フォームを含む', () => {
    const html = renderLiftForm(emptyStore(), '2026-08-05', 'lift_heavy');
    expect(html).toMatch(/id="add-exercise-toggle"[^>]*aria-expanded="false"/);
    expect(html).toMatch(/id="add-exercise-form"[^>]*hidden/);
    expect(html).toContain('id="new-ex-name"');
    expect(html).toContain('id="new-ex-category"');
    expect(html).toContain('id="add-exercise-confirm"');
    expect(html).toContain('id="add-exercise-cancel"');
  });

  it('部位カテゴリの選択肢が CATEGORIES と同じ9件、既定選択は「その他」', () => {
    const html = renderLiftForm(emptyStore(), '2026-08-05', 'lift_heavy');
    const match = html.match(/<select id="new-ex-category">([\s\S]*?)<\/select>/);
    expect(match).not.toBeNull();
    const options = [...match![1]!.matchAll(/<option value="([a-z_]+)"( selected)?>/g)];
    expect(options.map((o) => o[1])).toEqual(CATEGORIES);
    expect(options.filter((o) => o[2]).map((o) => o[1])).toEqual(['other']);
  });
});

describe('lastSetsFor', () => {
  it('直近のセッションのセット構成のみを setIndex 順で返す', () => {
    const store: Store = {
      ...emptyStore(),
      sessions: [
        makeSession({ id: 's1', date: '2026-08-01' }),
        makeSession({ id: 's2', date: '2026-08-03' }),
      ],
      liftSets: [
        makeSet({ id: 'l1', sessionId: 's1', exerciseId: 'ex1', setIndex: 0, weightKg: 40, reps: 8 }),
        makeSet({ id: 'l2', sessionId: 's1', exerciseId: 'ex1', setIndex: 1, weightKg: 42, reps: 6 }),
        // s2（より新しい日付）の行を意図的に setIndex の昇順ではなく登録する
        makeSet({ id: 'l4', sessionId: 's2', exerciseId: 'ex1', setIndex: 1, weightKg: 52, reps: 5 }),
        makeSet({ id: 'l3', sessionId: 's2', exerciseId: 'ex1', setIndex: 0, weightKg: 50, reps: 6 }),
      ],
    };
    const result = lastSetsFor(store, 'ex1');
    expect(result.map((s) => s.id)).toEqual(['l3', 'l4']);
    expect(result.map((s) => ({ weightKg: s.weightKg, reps: s.reps }))).toEqual([
      { weightKg: 50, reps: 6 },
      { weightKg: 52, reps: 5 },
    ]);
  });

  it('該当種目の記録が1件もなければ空配列を返す', () => {
    const store = emptyStore();
    expect(lastSetsFor(store, 'none')).toEqual([]);
  });

  it('他の種目のセットは無視する', () => {
    const store: Store = {
      ...emptyStore(),
      sessions: [makeSession({ id: 's1', date: '2026-08-01' })],
      liftSets: [
        makeSet({ id: 'l1', sessionId: 's1', exerciseId: 'ex1', setIndex: 0, weightKg: 40, reps: 8 }),
        makeSet({ id: 'l2', sessionId: 's1', exerciseId: 'ex2', setIndex: 0, weightKg: 100, reps: 3 }),
      ],
    };
    expect(lastSetsFor(store, 'ex1').map((s) => s.id)).toEqual(['l1']);
  });
});

describe('renderSetRows（前回値の複製）', () => {
  it('前回のセット構成をそのまま複製した行を出す', () => {
    const store: Store = {
      ...emptyStore(),
      sessions: [makeSession({ id: 's1', date: '2026-08-01' })],
      liftSets: [
        makeSet({ id: 'l1', sessionId: 's1', exerciseId: 'ex1', setIndex: 0, weightKg: 60, reps: 5 }),
        makeSet({ id: 'l2', sessionId: 's1', exerciseId: 'ex1', setIndex: 1, weightKg: 60, reps: 5 }),
        makeSet({ id: 'l3', sessionId: 's1', exerciseId: 'ex1', setIndex: 2, weightKg: 55, reps: 8 }),
      ],
    };
    const html = renderSetRows(store, 'ex1');
    expect((html.match(/class="set-row"/g) ?? []).length).toBe(3);
    expect(html).toMatch(/id="w-0" name="weight" type="text"\s+inputmode="decimal" value="60"/);
    expect(html).toMatch(/id="w-2" name="weight" type="text"\s+inputmode="decimal" value="55"/);
    expect(html).toMatch(/id="r-2" name="reps" type="text"\s+inputmode="numeric" value="8"/);
    expect(html).toContain('前回の構成を読み込みました。');
  });

  it('前回記録がない種目は重量0・レップ0の1行だけを出す', () => {
    const html = renderSetRows(emptyStore(), 'unknown-exercise');
    expect((html.match(/class="set-row"/g) ?? []).length).toBe(1);
    expect(html).toContain('id="w-0"');
    expect(html).toContain('この種目は初回です。');
  });

  it('各入力に対応する label[for] が存在する（スクリーンリーダー向け）', () => {
    const store: Store = {
      ...emptyStore(),
      sessions: [makeSession({ id: 's1', date: '2026-08-01' })],
      liftSets: [makeSet({ id: 'l1', sessionId: 's1', exerciseId: 'ex1', setIndex: 0, weightKg: 30, reps: 10 })],
    };
    const html = renderSetRows(store, 'ex1');
    expect(html).toContain('for="w-0"');
    expect(html).toContain('for="r-0"');
  });
});

describe('isLiftType / isValidSessionType', () => {
  it('lift_heavy と lift_volume だけがウエイト系と判定される', () => {
    expect(isLiftType('lift_heavy')).toBe(true);
    expect(isLiftType('lift_volume')).toBe(true);
    expect(isLiftType('basketball')).toBe(false);
    expect(isLiftType('recovery')).toBe(false);
  });

  it('既知の7種別のみ有効と判定する', () => {
    for (const t of ALL_TYPES) {
      expect(isValidSessionType(t)).toBe(true);
    }
    expect(isValidSessionType('unknown')).toBe(false);
    expect(isValidSessionType(undefined)).toBe(false);
  });
});

describe('normalizeExerciseName', () => {
  it('前後の空白を取り除く', () => {
    expect(normalizeExerciseName('  ケーブルクランチ  ')).toBe('ケーブルクランチ');
  });

  it('空文字は null を返す', () => {
    expect(normalizeExerciseName('')).toBeNull();
  });

  it('空白だけの入力は null を返す', () => {
    expect(normalizeExerciseName('   ')).toBeNull();
  });

  it('前後に空白がなければそのまま返す', () => {
    expect(normalizeExerciseName('サイドプランク')).toBe('サイドプランク');
  });
});
