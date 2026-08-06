import { describe, it, expect } from 'vitest';
import { lastDayOfMonth, isValidMonth, isValidDay, renderDayDetail } from '../src/ui/history';
import { emptyStore } from '../src/db/store';
import type { Session, Store } from '../src/core/types';

function withSessions(sessions: Session[]): Store {
  return { ...emptyStore(), sessions };
}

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

describe('renderDayDetail の RPE 遅延入力', () => {
  it('RPE 未入力のセッションにだけ RPE グリッドを出す', () => {
    const store = withSessions([
      { id: 'a', date: '2026-08-05', type: 'basketball', durationMin: 90, rpe: null },
      { id: 'b', date: '2026-08-05', type: 'lift_heavy', durationMin: 60, rpe: 7 },
    ]);
    const html = renderDayDetail(store, '2026-08-05', '2026-08-05');
    expect(html).toContain('data-rpe-session="a"');
    expect(html).not.toContain('data-rpe-session="b"');
    // 入力済みのセッションは従来どおり数値の表示だけ
    expect(html).toContain('RPE 7');
    expect(html).toContain('RPE 未入力');
  });

  it('同じ日に複数の未入力セッションがあっても radio の name が混ざらない', () => {
    const store = withSessions([
      { id: 'a', date: '2026-08-05', type: 'basketball', durationMin: 90, rpe: null },
      { id: 'b', date: '2026-08-05', type: 'conditioning', durationMin: 30, rpe: null },
    ]);
    const html = renderDayDetail(store, '2026-08-05', '2026-08-05');
    expect((html.match(/name="rpe-a"/g) ?? []).length).toBe(11);
    expect((html.match(/name="rpe-b"/g) ?? []).length).toBe(11);
    expect(html).not.toContain('name="rpe"');
  });

  it('RPE がすべて入力済みならグリッドは1つも出ない', () => {
    const store = withSessions([
      { id: 'a', date: '2026-08-05', type: 'basketball', durationMin: 90, rpe: 5 },
    ]);
    const html = renderDayDetail(store, '2026-08-05', '2026-08-05');
    expect(html).not.toContain('data-rpe-session');
    expect(html).not.toContain('rpe-grid');
  });
});
