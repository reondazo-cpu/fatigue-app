import { describe, it, expect } from 'vitest';
import { exportJson, importJson, exportSessionsCsv } from '../src/db/io';
import { emptyStore } from '../src/db/store';

function populated() {
  const s = emptyStore();
  s.sessions.push(
    { id: 'a', date: '2026-08-01', type: 'game', durationMin: 40, rpe: 8, note: 'カンマ, と "引用符" を含む' },
    { id: 'b', date: '2026-08-02', type: 'lift_heavy', durationMin: 60, rpe: null },
  );
  s.checkins.push({
    id: 'c', date: '2026-08-01', sleepQuality: 3, stress: 2, soreness: 4, fatigue: 3,
    sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
  });
  return s;
}

describe('往復', () => {
  it('エクスポートしてインポートすると元に戻る', () => {
    const before = populated();
    const result = importJson(exportJson(before));
    expect(result.ok).toBe(true);
    // toEqual は値が undefined のプロパティを無視してしまうため、
    // notifyMorning/seasonPhase のようにキーの有無自体が意味を持つ場合の
    // 崩れを検出できない。toStrictEqual で往復性を厳密に検証する。
    if (result.ok) expect(result.store).toStrictEqual(before);
  });
});

describe('importJson', () => {
  it('壊れた JSON はエラーを返す（例外を投げない）', () => {
    const r = importJson('{ broken');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('読み取れません');
  });

  it('BASELINE のデータでなければエラーを返す', () => {
    const r = importJson(JSON.stringify({ hello: 'world' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('BASELINE');
  });

  it('version が文字列の "1" なら弾く（厳密比較）', () => {
    const r = importJson(JSON.stringify({ version: '1' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('BASELINE');
  });

  it('settings が空でも既定の typeCoefficients で補う（型エラーで起動不能にならない）', () => {
    const r = importJson(JSON.stringify({ version: 1, settings: {} }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.store.settings.typeCoefficients.game).toBe(1.2);
  });

  it('typeCoefficients が数値でない値を持っていても既定値に戻す（NaN 化を防ぐ）', () => {
    const r = importJson(
      JSON.stringify({ version: 1, settings: { typeCoefficients: { game: 'あ' } } }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.store.settings.typeCoefficients.game).toBe(1.2);
      expect(Number.isFinite(r.store.settings.typeCoefficients.game)).toBe(true);
    }
  });

  it('sessions が文字列でも配列として扱い、例外を投げない（起動不能を防ぐ）', () => {
    const r = importJson(JSON.stringify({ version: 1, sessions: 'corrupted' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Array.isArray(r.store.sessions)).toBe(true);
      expect(() => r.store.sessions.map((x) => x)).not.toThrow();
    }
  });

  it('exercises が配列でオブジェクトの場合、そのフィールドだけ矯正しストア全体は捨てない', () => {
    const r = importJson(JSON.stringify({ version: 1, exercises: { not: 'array' }, sessions: [] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Array.isArray(r.store.exercises)).toBe(true);
      expect(r.store.exercises.length).toBeGreaterThan(0);
      expect(r.store.sessions).toEqual([]);
    }
  });

  it('exercises が空配列ならそのまま尊重する', () => {
    const r = importJson(JSON.stringify({ version: 1, exercises: [] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.store.exercises).toEqual([]);
  });
});

describe('exportSessionsCsv', () => {
  it('ヘッダ行と各セッションの行を出す', () => {
    // BOM は空白扱いされ trim() で失われるため、内容の比較は BOM を除いてから行う。
    const lines = exportSessionsCsv(populated()).trim().split('\n');
    expect(lines[0]).toBe('date,type,duration_min,rpe,jump_band,contact_level,note');
    expect(lines).toHaveLength(3);
  });

  it('カンマと引用符を含む値を正しくエスケープする', () => {
    const csv = exportSessionsCsv(populated());
    expect(csv).toContain('"カンマ, と ""引用符"" を含む"');
  });

  it('RPE 未入力は空欄にする', () => {
    const lines = exportSessionsCsv(populated()).trim().split('\n');
    expect(lines[2]).toBe('2026-08-02,lift_heavy,60,,,,');
  });

  it('先頭に UTF-8 BOM を付ける', () => {
    const csv = exportSessionsCsv(populated());
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('=, +, -, @ で始まるメモは数式インジェクション対策でエスケープする', () => {
    const s = emptyStore();
    s.sessions.push(
      { id: 'x', date: '2026-08-01', type: 'game', durationMin: 10, rpe: 5, note: '-2kg' },
      { id: 'y', date: '2026-08-02', type: 'game', durationMin: 10, rpe: 5, note: '+3回' },
      { id: 'z', date: '2026-08-03', type: 'game', durationMin: 10, rpe: 5, note: '=SUM(A1)' },
    );
    const lines = exportSessionsCsv(s).trim().split('\n');
    expect(lines[1]).toBe("2026-08-01,game,10,5,,,'-2kg");
    expect(lines[2]).toBe("2026-08-02,game,10,5,,,'+3回");
    expect(lines[3]).toBe("2026-08-03,game,10,5,,,'=SUM(A1)");
  });
});
