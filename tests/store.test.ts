import { describe, it, expect, beforeEach } from 'vitest';
import { STORAGE_KEY, emptyStore, loadStore, normalizeStore, saveStore } from '../src/db/store';
import { PRESET_EXERCISES } from '../src/db/presets';
import { volumeByCategory } from '../src/core/volume';

/** localStorage 互換の最小実装。core と db をブラウザなしでテストするために使う。 */
class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

let storage: Storage;
beforeEach(() => { storage = new MemoryStorage(); });

describe('loadStore', () => {
  it('未保存なら種目プリセット入りの空ストアを返す', () => {
    const s = loadStore(storage);
    expect(s.version).toBe(1);
    expect(s.sessions).toEqual([]);
    expect(s.exercises).toHaveLength(PRESET_EXERCISES.length);
    expect(s.exercises.every((e) => e.id.length > 0)).toBe(true);
  });

  it('壊れた JSON なら空ストアに戻す（例外を投げない）', () => {
    storage.setItem(STORAGE_KEY, '{ not json');
    expect(() => loadStore(storage)).not.toThrow();
    expect(loadStore(storage).sessions).toEqual([]);
  });

  it('未知のバージョンなら空ストアに戻す', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 99 }));
    expect(loadStore(storage).version).toBe(1);
  });

  it('保存した内容をそのまま読み戻す', () => {
    const s = emptyStore();
    s.sessions.push({
      id: 'a', date: '2026-08-01', type: 'game', durationMin: 40, rpe: 8,
    });
    saveStore(storage, s);
    expect(loadStore(storage).sessions).toEqual(s.sessions);
  });

  it('欠けたフィールドは既定値で補う', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, sessions: [] }));
    const s = loadStore(storage);
    expect(s.checkins).toEqual([]);
    expect(s.settings.typeCoefficients.game).toBe(1.2);
  });

  it('sessions が文字列など配列でない場合、そのフィールドだけ既定値の配列に矯正する（起動不能を防ぐ）', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, sessions: 'corrupted' }));
    const s = loadStore(storage);
    expect(Array.isArray(s.sessions)).toBe(true);
    expect(() => s.sessions.map((x) => x)).not.toThrow();
  });

  it('checkins/liftSets/jumpTests/overrides がオブジェクトでも配列に矯正する', () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        checkins: { a: 1 },
        liftSets: { a: 1 },
        jumpTests: { a: 1 },
        overrides: { a: 1 },
      }),
    );
    const s = loadStore(storage);
    expect(s.checkins).toEqual([]);
    expect(s.liftSets).toEqual([]);
    expect(s.jumpTests).toEqual([]);
    expect(s.overrides).toEqual([]);
  });

  it('exercises が空配列ならプリセットで上書きせずそのまま尊重する', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, exercises: [] }));
    const s = loadStore(storage);
    expect(s.exercises).toEqual([]);
  });
});

describe('normalizeStore', () => {
  it('object でない値は null を返す', () => {
    expect(normalizeStore(null)).toBeNull();
    expect(normalizeStore('string')).toBeNull();
    expect(normalizeStore(42)).toBeNull();
    expect(normalizeStore([1, 2, 3])).toBeNull();
  });

  it('version が number の 1 でなければ null を返す（文字列 "1" も含む厳密比較）', () => {
    expect(normalizeStore({ version: '1' })).toBeNull();
    expect(normalizeStore({ version: 99 })).toBeNull();
    expect(normalizeStore({})).toBeNull();
  });

  it('settings が空オブジェクトでも typeCoefficients.game が既定値になる', () => {
    const s = normalizeStore({ version: 1, settings: {} });
    expect(s).not.toBeNull();
    expect(s?.settings.typeCoefficients.game).toBe(1.2);
  });

  it('typeCoefficients に数値でない値が入っていても既定値に戻す（NaN 化を防ぐ）', () => {
    const s = normalizeStore({
      version: 1,
      settings: { typeCoefficients: { game: 'あ' } },
    });
    expect(s).not.toBeNull();
    expect(s?.settings.typeCoefficients.game).toBe(1.2);
    expect(Number.isFinite(s?.settings.typeCoefficients.game)).toBe(true);
  });

  it('readinessWeights も同様にフィールド単位で既定値に戻す', () => {
    const s = normalizeStore({
      version: 1,
      settings: { readinessWeights: { hooper: 'あ', sleepHours: 0.9 } },
    });
    expect(s).not.toBeNull();
    expect(s?.settings.readinessWeights.hooper).toBe(-0.3);
    expect(s?.settings.readinessWeights.sleepHours).toBe(0.9);
  });

  it('notifyMorning / seasonPhase は文字列以外なら採用しない', () => {
    const s = normalizeStore({ version: 1, settings: { notifyMorning: 123, seasonPhase: 'off' } });
    expect(s).not.toBeNull();
    expect(s?.settings.notifyMorning).toBeUndefined();
    expect(s?.settings.seasonPhase).toBe('off');
  });

  it('notifyMorning / seasonPhase が省略された入力では、キー自体を持たない（往復性のため）', () => {
    const s = normalizeStore({ version: 1 });
    expect(s).not.toBeNull();
    expect(Object.prototype.hasOwnProperty.call(s!.settings, 'notifyMorning')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(s!.settings, 'seasonPhase')).toBe(false);
  });

  it('配列の要素に null や数値・文字列が混ざっていても、壊れた要素だけを落とし正常な要素は残す', () => {
    const s = normalizeStore({
      version: 1,
      exercises: [null, { id: 'e1', name: 'x', category: 'quad', isArchived: false }, 42],
      checkins: [null, 'corrupted', { id: 'c1', date: '2026-08-01' }],
      sessions: [123, { id: 's1', date: '2026-08-01', type: 'lift_heavy', durationMin: 40, rpe: 8 }],
      liftSets: [null],
      jumpTests: ['x', null],
      overrides: [null, { id: 'o1' }],
    });
    expect(s).not.toBeNull();
    expect(s?.exercises).toEqual([{ id: 'e1', name: 'x', category: 'quad', isArchived: false }]);
    expect(s?.checkins).toEqual([{ id: 'c1', date: '2026-08-01' }]);
    expect(s?.sessions).toEqual([
      { id: 's1', date: '2026-08-01', type: 'lift_heavy', durationMin: 40, rpe: 8 },
    ]);
    expect(s?.liftSets).toEqual([]);
    expect(s?.jumpTests).toEqual([]);
    expect(s?.overrides).toEqual([{ id: 'o1' }]);
  });

  it('exercises に null 要素が混ざっていても volumeByCategory まで通して落ちない（統合テスト）', () => {
    // レビューで指摘された再現入力: exercises[0] が null。
    // 修正前は normalizeStore を素通りし、volume.ts の
    // `exercises.map((e) => [e.id, e.category])` で null.id を読んで TypeError になる。
    const s = normalizeStore({
      version: 1,
      exercises: [null, { id: 'e1', name: 'x', category: 'quad', isArchived: false }],
      sessions: [{ id: 's1', date: '2026-08-01', type: 'lift_heavy', durationMin: 40, rpe: 8 }],
      liftSets: [{ id: 'l1', sessionId: 's1', exerciseId: 'e1', setIndex: 1, weightKg: 50, reps: 5 }],
    });
    expect(s).not.toBeNull();
    expect(() => volumeByCategory(s!.liftSets, s!.exercises)).not.toThrow();
    const byCat = volumeByCategory(s!.liftSets, s!.exercises);
    expect(byCat.quad).toBe(250);
  });
});

describe('PRESET_EXERCISES', () => {
  it('下肢4部位すべてを含む', () => {
    const cats = new Set(PRESET_EXERCISES.map((e) => e.category));
    for (const c of ['quad', 'hamstring', 'glute', 'calf']) {
      expect(cats.has(c as never)).toBe(true);
    }
  });

  it('種目名が重複しない', () => {
    const names = PRESET_EXERCISES.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
