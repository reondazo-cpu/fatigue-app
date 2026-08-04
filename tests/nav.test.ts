import { describe, it, expect } from 'vitest';
import { renderNav } from '../src/ui/nav';

function hrefNames(html: string): string[] {
  return [...html.matchAll(/href="#\/(\w+)"/g)].map((m) => m[1]!);
}

describe('renderNav', () => {
  it('下タブは5個で、checkin は含まれない（RouteName は6種類あってもタブは増えない）', () => {
    const html = renderNav('home');
    const names = hrefNames(html);
    expect(names).toHaveLength(5);
    expect(names).not.toContain('checkin');
    expect(names).toEqual(['home', 'record', 'history', 'week', 'settings']);
  });

  it('renderNav("checkin") を呼んでも例外にならず、どのタブも on にならない', () => {
    let html = '';
    expect(() => { html = renderNav('checkin'); }).not.toThrow();
    expect(hrefNames(html)).toHaveLength(5);
    expect(html).not.toContain('nav-item tap on');
    expect(html).not.toContain('aria-current');
  });

  it('タブに存在するルートをアクティブにすると、そのタブだけ on になる', () => {
    const html = renderNav('record');
    const onCount = (html.match(/nav-item tap on/g) ?? []).length;
    expect(onCount).toBe(1);
    expect(html).toContain('aria-current="page"');
    // aria-current は1つのタブにしか付かない
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1);
  });

  it('checkin をアクティブにしても、生成される5タブの中身自体は home 表示時と同じ', () => {
    expect(hrefNames(renderNav('checkin'))).toEqual(hrefNames(renderNav('home')));
  });
});
