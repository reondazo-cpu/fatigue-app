import type { RouteName } from './router';

/**
 * 下タブに表示するルートの部分集合。
 *
 * `RouteName`（router.ts）は将来 checkin のようなタブに出さない画面を
 * 増やせるよう 6 種類ある。ここを `Record<RouteName, string>` にすると、
 * RouteName が増えるたびに ICONS/LABELS を埋める義務が生じ、結果として
 * 下タブの項目が黙って増えてしまう。それを避けるため、タブに出す
 * ルートは NavRouteName という明示的な部分集合の型にし、ICONS/LABELS も
 * その部分集合だけをキーとする。NAV_ROUTES 配列だけがタブの構成を決める。
 */
export type NavRouteName = 'home' | 'record' | 'history' | 'week' | 'settings';

/** 下タブに出すルート。この配列の順序・要素数がそのままタブの見た目になる。 */
const NAV_ROUTES: readonly NavRouteName[] = ['home', 'record', 'history', 'week', 'settings'];

const ICONS: Record<NavRouteName, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/>',
  record: '<path d="M12 5v14M5 12h14"/>',
  history: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  week: '<path d="M4 20V10M10 20V4M16 20v-8M22 20h-20"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
};

const LABELS: Record<NavRouteName, string> = {
  home: 'ホーム', record: '記録', history: '履歴', week: '週次', settings: '設定',
};

/**
 * `active` は RouteName 全体を受け取れる（checkin 画面の表示中でも呼べる）。
 * `active` が下タブに存在しないルート（例: checkin）のときは、
 * どのタブも `.on`/`aria-current` にならない。
 */
export function renderNav(active: RouteName): string {
  const items = NAV_ROUTES.map((name) => {
    const on = name === active;
    return `<a class="nav-item tap${on ? ' on' : ''}" href="#/${name}"
      ${on ? 'aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>
      <span>${LABELS[name]}</span>
    </a>`;
  }).join('');
  return `<nav class="nav" aria-label="メインナビゲーション">${items}</nav>`;
}
