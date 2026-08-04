import { describe, it, expect, afterEach } from 'vitest';
import { newId } from '../src/core/id';

describe('newId', () => {
  it('呼ぶたびに異なる文字列を返す（多数回呼んで重複がない）', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) ids.add(newId());
    expect(ids.size).toBe(1000);
  });

  it('空文字列を返さない', () => {
    expect(newId().length).toBeGreaterThan(0);
  });
});

describe('newId: crypto が使えない環境でのフォールバック', () => {
  // globalThis.crypto は環境によって getter-only（再代入不可）のことがある
  // ため、単純な代入ではなく defineProperty で差し替え、元のプロパティ記述子
  // を保存して afterEach で必ず復元する。
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'crypto', originalDescriptor);
    }
  });

  it('crypto.randomUUID が存在しない環境でも動作する（getRandomValues にフォールバック）', () => {
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      value: { getRandomValues: original.getRandomValues.bind(original) },
      configurable: true,
      writable: true,
    });
    const id = newId();
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
  });

  it('crypto グローバル自体が存在しない環境でも動作する（Math.random にフォールバック）', () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const id = newId();
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
  });

  it('フォールバック経路でも呼ぶたびに異なる文字列を返す', () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const ids = new Set<string>();
    for (let i = 0; i < 200; i++) ids.add(newId());
    expect(ids.size).toBe(200);
  });
});
