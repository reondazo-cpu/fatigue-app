import { describe, it, expect, beforeEach } from 'vitest';
import { currentRoute, navigate } from '../src/ui/router';

/**
 * テスト環境は vitest environment: 'node' なので、ブラウザの
 * `location`/`window` はグローバルに存在しない。store.test.ts が
 * localStorage を最小実装で差し替えているのと同じ考え方で、
 * `location` だけを最小限に模倣する。
 */
function setHash(hash: string): void {
  (globalThis as unknown as { location: { hash: string } }).location = { hash };
}

describe('currentRoute', () => {
  beforeEach(() => {
    setHash('');
  });

  it('ハッシュなしなら home になる', () => {
    setHash('');
    expect(currentRoute()).toEqual({ name: 'home' });
  });

  it('#/checkin を { name: "checkin" } として解釈する', () => {
    setHash('#/checkin');
    expect(currentRoute()).toEqual({ name: 'checkin' });
  });

  it('#/history/2026-08-03 のようにパラメータ付きも解釈する', () => {
    setHash('#/history/2026-08-03');
    expect(currentRoute()).toEqual({ name: 'history', param: '2026-08-03' });
  });

  it('未知のルート名は home にフォールバックする', () => {
    setHash('#/unknown');
    expect(currentRoute()).toEqual({ name: 'home' });
  });

  it('先頭の # のみ（スラッシュなし）でも解釈できる', () => {
    setHash('#record');
    expect(currentRoute()).toEqual({ name: 'record' });
  });
});

describe('navigate', () => {
  it('location.hash を #/path 形式に設定する', () => {
    setHash('');
    navigate('record');
    expect((globalThis as unknown as { location: { hash: string } }).location.hash).toBe('#/record');
  });

  it('checkin のような下タブに出ないルートにも遷移できる', () => {
    setHash('');
    navigate('checkin');
    expect((globalThis as unknown as { location: { hash: string } }).location.hash).toBe('#/checkin');
  });
});
