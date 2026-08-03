import { describe, it, expect } from 'vitest';
import { addDays, diffDays, eachDay, toISODate, weekdayJa } from '../src/core/dates';

describe('dates', () => {
  it('addDays は月をまたぐ', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('addDays は閏年を扱う', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('diffDays は暦日の差を返す', () => {
    expect(diffDays('2026-08-01', '2026-08-03')).toBe(2);
    expect(diffDays('2026-08-03', '2026-08-03')).toBe(0);
    expect(diffDays('2026-08-03', '2026-08-01')).toBe(-2);
  });

  it('eachDay は両端を含む連続した日付を返す', () => {
    expect(eachDay('2026-08-01', '2026-08-04'))
      .toEqual(['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04']);
    expect(eachDay('2026-08-03', '2026-08-03')).toEqual(['2026-08-03']);
  });

  it('eachDay は逆順の範囲で空配列を返す', () => {
    expect(eachDay('2026-08-04', '2026-08-01')).toEqual([]);
  });

  it('toISODate はローカル日付を返す（UTC に寄せない）', () => {
    const d = new Date(2026, 7, 3, 23, 30); // ローカルの 8/3 23:30
    expect(toISODate(d)).toBe('2026-08-03');
  });

  it('weekdayJa は曜日を1文字で返す', () => {
    expect(weekdayJa('2026-08-03')).toBe('月');
    expect(weekdayJa('2026-08-09')).toBe('日');
  });
});
