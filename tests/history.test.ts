import { describe, it, expect } from 'vitest';
import { lastDayOfMonth, isValidMonth, isValidDay } from '../src/ui/history';

describe('lastDayOfMonth', () => {
  it('平月の末日を返す', () => {
    expect(lastDayOfMonth('2026-08')).toBe('2026-08-31');
    expect(lastDayOfMonth('2026-04')).toBe('2026-04-30');
  });

  it('12月をまたいでも翌年に繰り上がらない', () => {
    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31');
  });

  it('閏年の2月を扱う', () => {
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    expect(lastDayOfMonth('2026-02')).toBe('2026-02-28');
  });
});

describe('isValidMonth', () => {
  it('YYYY-MM 形式かつ月が01〜12なら true', () => {
    expect(isValidMonth('2026-08')).toBe(true);
    expect(isValidMonth('2026-01')).toBe(true);
    expect(isValidMonth('2026-12')).toBe(true);
  });

  it('月が範囲外や形式違いなら false', () => {
    expect(isValidMonth('2026-00')).toBe(false);
    expect(isValidMonth('2026-13')).toBe(false);
    expect(isValidMonth('2026-8')).toBe(false);
    expect(isValidMonth('2026-08-03')).toBe(false);
    expect(isValidMonth('あ')).toBe(false);
    expect(isValidMonth(undefined)).toBe(false);
  });
});

describe('isValidDay', () => {
  it('実在する YYYY-MM-DD なら true', () => {
    expect(isValidDay('2026-08-03')).toBe(true);
    expect(isValidDay('2028-02-29')).toBe(true);
  });

  it('実在しない日付や形式違いなら false', () => {
    expect(isValidDay('2026-02-30')).toBe(false);
    expect(isValidDay('2026-13-01')).toBe(false);
    expect(isValidDay('2026-08')).toBe(false);
    expect(isValidDay('あ')).toBe(false);
    expect(isValidDay(undefined)).toBe(false);
  });
});
