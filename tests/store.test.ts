import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  STORAGE_KEY, emptyDropCounts, emptyStore, loadStore, normalizeStore, saveStore,
  setSaveErrorHandler,
} from '../src/db/store';
import type { SaveResult } from '../src/db/store';
import { PRESET_EXERCISES } from '../src/db/presets';
import { CATEGORIES, volumeByCategory } from '../src/core/volume';
import { computeMetrics } from '../src/core/metrics';

/** setItem が常に例外を投げる Storage。保存失敗のシミュレーション用。 */
class ThrowingStorage implements Storage {
  length = 0;
  clear() {}
  getItem() { return null; }
  key() { return null; }
  removeItem() {}
  setItem(): never { throw new Error('boom'); }
}

/** 容量超過（DOMException 形式）を投げる Storage。 */
class QuotaExceededStorage implements Storage {
  length = 0;
  clear() {}
  getItem() { return null; }
  key() { return null; }
  removeItem() {}
  setItem(): never {
    throw new DOMException('quota exceeded', 'QuotaExceededError');
  }
}

/** DOMException ではないが name/code だけを持つ容量超過相当のエラーを投げる Storage。 */
class QuotaLikeStorage implements Storage {
  length = 0;
  clear() {}
  getItem() { return null; }
  key() { return null; }
  removeItem() {}
  setItem(): never {
    throw Object.assign(new Error('quota'), { name: 'NS_ERROR_DOM_QUOTA_REACHED', code: 1014 });
  }
}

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

describe('saveStore', () => {
  afterEach(() => { setSaveErrorHandler(null); });

  it('成功時は { ok: true } を返す', () => {
    const result = saveStore(storage, emptyStore());
    expect(result).toEqual({ ok: true });
  });

  it('成功時はハンドラを呼ばない', () => {
    const handler = vi.fn();
    setSaveErrorHandler(handler);
    saveStore(storage, emptyStore());
    expect(handler).not.toHaveBeenCalled();
  });

  it('setItem が例外を投げても、saveStore は例外を投げず { ok: false } を返す', () => {
    let result: SaveResult | undefined;
    expect(() => {
      result = saveStore(new ThrowingStorage(), emptyStore());
    }).not.toThrow();
    expect(result?.ok).toBe(false);
  });

  it('容量超過（DOMException: QuotaExceededError）のときは原因が分かるメッセージを返す', () => {
    const result = saveStore(new QuotaExceededStorage(), emptyStore());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('容量');
  });

  it('DOMException でなくても name/code が容量超過相当なら原因が分かるメッセージを返す', () => {
    const result = saveStore(new QuotaLikeStorage(), emptyStore());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('容量');
  });

  it('容量超過以外の失敗では汎用メッセージを返す（「容量」は含まない）', () => {
    const result = saveStore(new ThrowingStorage(), emptyStore());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toContain('容量');
  });
});

describe('setSaveErrorHandler', () => {
  afterEach(() => { setSaveErrorHandler(null); });

  it('登録したハンドラが保存失敗時に呼ばれる', () => {
    const handler = vi.fn();
    setSaveErrorHandler(handler);
    saveStore(new ThrowingStorage(), emptyStore());
    expect(handler).toHaveBeenCalledTimes(1);
    expect(typeof handler.mock.calls[0]?.[0]).toBe('string');
  });

  it('null を渡すとハンドラ登録が解除される', () => {
    const handler = vi.fn();
    setSaveErrorHandler(handler);
    setSaveErrorHandler(null);
    saveStore(new ThrowingStorage(), emptyStore());
    expect(handler).not.toHaveBeenCalled();
  });

  it('ハンドラ自体が例外を投げても saveStore は落ちず、失敗結果を返す', () => {
    setSaveErrorHandler(() => { throw new Error('handler boom'); });
    let result: SaveResult | undefined;
    expect(() => {
      result = saveStore(new ThrowingStorage(), emptyStore());
    }).not.toThrow();
    expect(result?.ok).toBe(false);
  });
});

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
    // checkins/overrides は「object だが必須フィールドが欠けている」レコード
    // （例: { id: 'c1', date: '...' } だけで score 類がない）も、3周目以降は
    // 型を満たさない不完全なレコードとして落とす対象になったため、ここでは
    // 完全に妥当なレコードを1件混ぜて「壊れた要素だけが落ちる」ことを検証する。
    const s = normalizeStore({
      version: 1,
      exercises: [null, { id: 'e1', name: 'x', category: 'quad', isArchived: false }, 42],
      checkins: [
        null, 'corrupted',
        {
          id: 'c1', date: '2026-08-01',
          sleepQuality: 3, stress: 2, soreness: 4, fatigue: 3,
          sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
        },
      ],
      sessions: [123, { id: 's1', date: '2026-08-01', type: 'lift_heavy', durationMin: 40, rpe: 8 }],
      liftSets: [null],
      jumpTests: ['x', null],
      overrides: [null, { id: 'o1', date: '2026-08-01', adviceKey: 'cmj_drop', followed: true }],
    });
    expect(s).not.toBeNull();
    expect(s?.exercises).toEqual([{ id: 'e1', name: 'x', category: 'quad', isArchived: false }]);
    expect(s?.checkins).toEqual([{
      id: 'c1', date: '2026-08-01',
      sleepQuality: 3, stress: 2, soreness: 4, fatigue: 3,
      sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
    }]);
    expect(s?.sessions).toEqual([
      { id: 's1', date: '2026-08-01', type: 'lift_heavy', durationMin: 40, rpe: 8 },
    ]);
    expect(s?.liftSets).toEqual([]);
    expect(s?.jumpTests).toEqual([]);
    expect(s?.overrides).toEqual([{ id: 'o1', date: '2026-08-01', adviceKey: 'cmj_drop', followed: true }]);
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

describe('normalizeStore: レコード単位の検証（不変条件: 戻り値の Store は core/types.ts の宣言と実行時の形が一致する）', () => {
  it('date が欠落した jumpTests レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      jumpTests: [{ id: 'j1', type: 'cmj', heightCm: 40 }],
    });
    expect(s?.jumpTests).toEqual([]);
  });

  it('date が実在しない日付（2026-02-30 等）の jumpTests レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      jumpTests: [{ id: 'j1', date: '2026-02-30', type: 'cmj', heightCm: 40 }],
    });
    expect(s?.jumpTests).toEqual([]);
  });

  it('date の形式が YYYY-MM-DD でない jumpTests/sessions レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      jumpTests: [{ id: 'j1', date: '2026/08/01', type: 'cmj', heightCm: 40 }],
      sessions: [{ id: 's1', date: '2026/08/01', type: 'basketball', durationMin: 90, rpe: 6 }],
    });
    expect(s?.jumpTests).toEqual([]);
    expect(s?.sessions).toEqual([]);
  });

  it('heightCm が非数値の jumpTests レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      jumpTests: [{ id: 'j1', date: '2026-08-01', type: 'cmj', heightCm: 'たかい' }],
    });
    expect(s?.jumpTests).toEqual([]);
  });

  it('未知の type の jumpTests レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      jumpTests: [{ id: 'j1', date: '2026-08-01', type: 'drop_jump', heightCm: 40 }],
    });
    expect(s?.jumpTests).toEqual([]);
  });

  it('rpe が欠落した sessions レコードは捨てずに rpe: null に矯正する', () => {
    const s = normalizeStore({
      version: 1,
      sessions: [{ id: 's1', date: '2026-08-01', type: 'basketball', durationMin: 90 }],
    });
    expect(s?.sessions).toEqual([
      { id: 's1', date: '2026-08-01', type: 'basketball', durationMin: 90, rpe: null },
    ]);
  });

  it('rpe が非数値の sessions レコードも捨てずに rpe: null に矯正する', () => {
    const s = normalizeStore({
      version: 1,
      sessions: [{ id: 's1', date: '2026-08-01', type: 'basketball', durationMin: 90, rpe: 'たかい' }],
    });
    expect(s?.sessions).toEqual([
      { id: 's1', date: '2026-08-01', type: 'basketball', durationMin: 90, rpe: null },
    ]);
  });

  it('未知の SessionType のレコードは捨てずに残す（load.ts の 1.0 フォールバックに任せる方針）', () => {
    const s = normalizeStore({
      version: 1,
      sessions: [{ id: 's1', date: '2026-08-01', type: '存在しない種別', durationMin: 90, rpe: 6 }],
    });
    expect(s?.sessions).toHaveLength(1);
    expect(s?.sessions[0]?.type).toBe('存在しない種別');
  });

  it('durationMin が非数値の sessions レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      sessions: [{ id: 's1', date: '2026-08-01', type: 'basketball', durationMin: 'たくさん', rpe: 6 }],
    });
    expect(s?.sessions).toEqual([]);
  });

  it('checkins のスコアが非数値のレコードは捨てる（NaN 汚染を防ぐ）', () => {
    const s = normalizeStore({
      version: 1,
      checkins: [{
        id: 'c1', date: '2026-08-01',
        sleepQuality: 'ふつう', stress: 2, soreness: 4, fatigue: 3,
        sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
      }],
    });
    expect(s?.checkins).toEqual([]);
  });

  it('checkins のスコアが範囲外・非整数でも捨てずに 1〜7 の整数へクランプする', () => {
    const s = normalizeStore({
      version: 1,
      checkins: [{
        id: 'c1', date: '2026-08-01',
        sleepQuality: 9, stress: -3, soreness: 4, fatigue: 3.6,
        sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
      }],
    });
    expect(s?.checkins).toEqual([{
      id: 'c1', date: '2026-08-01',
      sleepQuality: 7, stress: 1, soreness: 4, fatigue: 4,
      sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
    }]);
  });

  it('createdAt が欠落した checkins レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      checkins: [{
        id: 'c1', date: '2026-08-01',
        sleepQuality: 3, stress: 2, soreness: 4, fatigue: 3, sleepHours: 6.5,
      }],
    });
    expect(s?.checkins).toEqual([]);
  });

  it('id が文字列でない liftSets/overrides/exercises レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      liftSets: [{ id: 42, sessionId: 's1', exerciseId: 'e1', setIndex: 1, weightKg: 50, reps: 5 }],
      overrides: [{ id: 42, date: '2026-08-01', adviceKey: 'x', followed: true }],
      exercises: [{ id: 42, name: 'x', category: 'quad', isArchived: false }],
    });
    expect(s?.liftSets).toEqual([]);
    expect(s?.overrides).toEqual([]);
    expect(s?.exercises).toEqual([]);
  });

  it('weightKg/reps が非数値の liftSets レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      liftSets: [{ id: 'l1', sessionId: 's1', exerciseId: 'e1', setIndex: 1, weightKg: '重い', reps: 5 }],
    });
    expect(s?.liftSets).toEqual([]);
  });

  it('date が妥当でない overrides レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      overrides: [{ id: 'o1', date: '無効', adviceKey: 'x', followed: true }],
    });
    expect(s?.overrides).toEqual([]);
  });

  it('未知の category の exercises レコードは捨てる', () => {
    const s = normalizeStore({
      version: 1,
      exercises: [{ id: 'e1', name: 'x', category: '存在しない部位', isArchived: false }],
    });
    expect(s?.exercises).toEqual([]);
  });

  it('正常なレコードは1件も捨てられない（各型を1件ずつ含む完全なストア）', () => {
    const drops = emptyDropCounts();
    const input = {
      version: 1,
      exercises: [{ id: 'e1', name: 'スクワット', category: 'quad', isArchived: false }],
      checkins: [{
        id: 'c1', date: '2026-08-01',
        sleepQuality: 3, stress: 2, soreness: 4, fatigue: 3,
        sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
      }],
      sessions: [{ id: 's1', date: '2026-08-01', type: 'lift_heavy', durationMin: 40, rpe: 8 }],
      liftSets: [{ id: 'l1', sessionId: 's1', exerciseId: 'e1', setIndex: 1, weightKg: 50, reps: 5, rir: 2 }],
      jumpTests: [{ id: 'j1', date: '2026-08-01', type: 'cmj', heightCm: 40, condition: '通常' }],
      overrides: [{ id: 'o1', date: '2026-08-01', adviceKey: 'cmj_drop', followed: true }],
    };
    const s = normalizeStore(input, drops);
    expect(s).not.toBeNull();
    expect(s?.exercises).toHaveLength(1);
    expect(s?.checkins).toHaveLength(1);
    expect(s?.sessions).toHaveLength(1);
    expect(s?.liftSets).toHaveLength(1);
    expect(s?.jumpTests).toHaveLength(1);
    expect(s?.overrides).toHaveLength(1);
    expect(drops).toEqual(emptyDropCounts());
  });

  it('第2引数に DropCounts を渡すと、捨てた件数がフィールドごとに分かる', () => {
    const drops = emptyDropCounts();
    normalizeStore({
      version: 1,
      exercises: [null, { id: 'e1', name: 'x', category: 'quad', isArchived: false }],
      checkins: [{ id: 'c1' }],
      sessions: [{ id: 's1' }, { id: 's2' }],
      liftSets: [{ id: 'l1' }],
      jumpTests: [{ id: 'j1' }],
      overrides: [{ id: 'o1' }],
    }, drops);
    expect(drops).toEqual({
      exercises: 1, checkins: 1, sessions: 2, liftSets: 1, jumpTests: 1, overrides: 1,
    });
  });

  it('DropCounts を渡さなくても normalizeStore は今まで通り呼べる（内部で既定値を使う）', () => {
    expect(() => normalizeStore({
      version: 1,
      sessions: [{ id: 's1' }],
    })).not.toThrow();
  });
});

describe('normalizeStore と computeMetrics の統合テスト（不変条件が壊れると下流が落ちる／誤動作する再現の再発防止）', () => {
  it('jumpTests の date 欠落レコードが落とされ、computeMetrics が例外を投げない', () => {
    // 修正前は sanitizeArray が object であることしか見ていなかったため、
    // date のない jumpTests レコードがそのまま通過し、metrics.ts の
    // cmjDeviationPct 内の diffDays(j.date, date) が dates.ts の
    // undefined.split('-') で TypeError になり computeMetrics 全体が落ちた。
    const store = normalizeStore({
      version: 1,
      jumpTests: [{ id: 'j1', type: 'cmj', heightCm: 40 }],
      sessions: [{ id: 's1', date: '2026-08-01', type: 'basketball', durationMin: 60, rpe: 6 }],
    });
    expect(store).not.toBeNull();
    expect(store?.jumpTests).toEqual([]);
    expect(() => computeMetrics(store!, '2026-08-04')).not.toThrow();
  });

  it('rpe 欠落セッションが混ざっても、十分な日数が積み上がれば acwr が NaN 由来の null に固定されない', () => {
    // 修正前は s.rpe === null のチェックだけを見ており、rpe キー自体が
    // 欠落している（undefined）場合は素通りして 1.0 * undefined * durationMin
    // = NaN になり、EWMA を通じて以後の acute/chronic が永久に NaN 汚染された。
    const sessions: Record<string, unknown>[] = [];
    for (let i = 1; i <= 35; i++) {
      const date = i <= 31 ? `2026-07-${String(i).padStart(2, '0')}` : `2026-08-${String(i - 31).padStart(2, '0')}`;
      const raw: Record<string, unknown> = { id: `s${i}`, date, type: 'basketball', durationMin: 60 };
      if (i !== 20) raw.rpe = 6; // 20日目だけ rpe を欠落させる
      sessions.push(raw);
    }
    const store = normalizeStore({ version: 1, sessions });
    expect(store).not.toBeNull();
    expect(store?.sessions).toHaveLength(35);
    expect(store?.sessions.find((s) => s.id === 's20')?.rpe).toBeNull();

    const metrics = computeMetrics(store!, '2026-08-04');
    const last = metrics.at(-1);
    expect(last).toBeDefined();
    expect(last!.acwr).not.toBeNull();
    expect(Number.isFinite(last!.acwr as number)).toBe(true);
  });

  it('checkins のスコアが壊れていても readiness/hooperIndex が NaN にならず、advice が誤って as_planned にフォールバックしない', () => {
    // 修正前は checkins のスコアが非数値でも通過し、hooperIndex が NaN になった。
    // NaN は advice.ts の全ルールの比較（NaN < x など）を常に false にするため、
    // 実際には acwr_high 相当の過負荷が起きていても「予定通り実施可」という
    // 誤った安心情報だけが出てしまっていた。
    const sessions: Record<string, unknown>[] = [];
    for (let i = 1; i <= 35; i++) {
      const date = i <= 31 ? `2026-07-${String(i).padStart(2, '0')}` : `2026-08-${String(i - 31).padStart(2, '0')}`;
      // 29日目以降に負荷を急増させ、最終日の acwr が 1.5 を超えるようにする
      // （事前にシミュレーションで確認済み: 最終日 acwr ≈ 1.60）。
      const durationMin = i >= 29 ? 180 : 60;
      sessions.push({ id: `s${i}`, date, type: 'basketball', durationMin, rpe: 8 });
    }
    const checkins = [{
      id: 'c1', date: '2026-08-04',
      sleepQuality: '普通', stress: 2, soreness: 4, fatigue: 3,
      sleepHours: 6.5, createdAt: '2026-08-04T07:00:00',
    }];
    const store = normalizeStore({ version: 1, sessions, checkins });
    expect(store).not.toBeNull();
    expect(store?.checkins).toEqual([]); // 壊れたチェックインは記録として残らない

    const metrics = computeMetrics(store!, '2026-08-04');
    for (const m of metrics) {
      if (m.readiness !== null) expect(Number.isNaN(m.readiness)).toBe(false);
      if (m.hooperIndex !== null) expect(Number.isNaN(m.hooperIndex)).toBe(false);
    }
    const last = metrics.at(-1)!;
    expect(last.acwr).not.toBeNull();
    expect(last.acwr as number).toBeGreaterThan(1.5);
    expect(last.advice.some((a) => a.key === 'as_planned')).toBe(false);
    expect(last.advice.some((a) => a.key === 'acwr_high')).toBe(true);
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

describe('EXERCISE_CATEGORIES と CATEGORIES の一貫性', () => {
  it('normalizeStore は CATEGORIES の全カテゴリを受け入れる', () => {
    for (const cat of CATEGORIES) {
      const drops = emptyDropCounts();
      const raw = {
        version: 1,
        exercises: [{ id: 'e1', name: 'テスト種目', category: cat, isArchived: false }],
      };
      const store = normalizeStore(raw, drops);
      expect(store).not.toBeNull();
      expect(drops.exercises).toBe(0);
      expect(store!.exercises).toHaveLength(1);
      expect(store!.exercises[0]!.category).toBe(cat);
    }
  });
});
