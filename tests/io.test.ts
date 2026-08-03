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
    if (result.ok) expect(result.store).toEqual(before);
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
});

describe('exportSessionsCsv', () => {
  it('ヘッダ行と各セッションの行を出す', () => {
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
});
