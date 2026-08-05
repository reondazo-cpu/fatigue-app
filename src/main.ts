import './ui/tokens.css';
import { currentRoute, onRouteChange } from './ui/router';
import type { Route } from './ui/router';
import { renderNav } from './ui/nav';
import { loadStore, setSaveErrorHandler } from './db/store';
import { showToast } from './ui/toast';
import { toISODate } from './core/dates';
import { renderCheckin, bindCheckin } from './ui/checkin';

// 保存失敗（容量超過、プライベートブラウジングでの拒否等）をここで一度だけ
// 配線しておく。これにより、戻り値を確認していない saveStore の呼び出しが
// あっても失敗が黙って消えず、必ずトーストで気づける。
setSaveErrorHandler(showToast);

const app = document.getElementById('app')!;
const store = loadStore(localStorage);

/**
 * ルートごとの画面本体。Task 15 以降はここに各画面の描画関数を差し込む
 * （例: `home: renderHome(store)` のように置き換える）。現時点では
 * プレースホルダとして見出しだけを出す。`checkin` は下タブに出ない
 * 画面だが、ここでは他ルートと同様に扱い、描画自体は必ず行う。
 */
function renderScreen(route: Route): string {
  if (route.name === 'checkin') return renderCheckin(store, toISODate(new Date()));
  return `<main class="screen" tabindex="-1"><h1 class="label">${route.name}</h1></main>`;
}

function render(route: Route): void {
  app.innerHTML = renderScreen(route) + renderNav(route.name);
  // 画面遷移後、スクリーンリーダーのフォーカスを本文先頭に移す
  const main = app.querySelector('main');
  if (main) (main as HTMLElement).focus();
  // checkin 画面は入力ハンドラの配線が必要。DOM 挿入後に行う。
  if (route.name === 'checkin') {
    bindCheckin(app, store, toISODate(new Date()), () => {});
  }
}

render(currentRoute());
onRouteChange(render);
console.log('sessions:', store.sessions.length);
