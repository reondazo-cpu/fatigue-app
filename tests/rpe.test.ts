import { describe, it, expect } from 'vitest';
import { renderRpeGrid, RPE_LABELS } from '../src/ui/rpe';

describe('renderRpeGrid', () => {
  it('0〜10の11個のラジオボタンを持つ', () => {
    const html = renderRpeGrid('rpe', null);
    expect((html.match(/type="radio"/g) ?? []).length).toBe(11);
    for (let i = 0; i <= 10; i++) {
      expect(html).toContain(`value="${i}"`);
    }
  });

  it('6+5 の2段組グリッド（rpe-grid）を含む', () => {
    const html = renderRpeGrid('rpe', null);
    expect(html).toContain('class="rpe-grid"');
    expect((html.match(/class="rpe-cell"/g) ?? []).length).toBe(11);
  });

  it('name 引数がすべてのラジオボタンの name 属性になる', () => {
    const html = renderRpeGrid('custom-name', null);
    expect((html.match(/name="custom-name"/g) ?? []).length).toBe(11);
  });

  it('value が null のとき、どのセルも checked にならず「未選択」と表示する', () => {
    const html = renderRpeGrid('rpe', null);
    expect(html).not.toContain('checked');
    expect(html).toContain('未選択');
  });

  it('value を指定すると、そのセルだけ checked になりラベル付きの説明が出る', () => {
    const html = renderRpeGrid('rpe', 7);
    expect(html).toContain(`value="7" checked`);
    expect(html).toContain(`7 = ${RPE_LABELS[7]}`);
    // 他の値は checked が付かない
    expect(html).not.toContain('value="6" checked');
    expect(html).not.toContain('value="8" checked');
  });

  it('0（完全休息）も有効な選択として checked になる（0 は falsy だが null と区別する）', () => {
    const html = renderRpeGrid('rpe', 0);
    expect(html).toContain(`value="0" checked`);
    expect(html).toContain(`0 = ${RPE_LABELS[0]}`);
  });

  it('説明文は aria-live="polite" な要素に入る', () => {
    const html = renderRpeGrid('rpe', 3);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('id="rpe-desc"');
  });
});
