import './ui/tokens.css';
import { currentRoute, navigate, onRouteChange } from './ui/router';
import type { Route } from './ui/router';
import { renderNav } from './ui/nav';
import { loadStore, setSaveErrorHandler } from './db/store';
import { showToast } from './ui/toast';
import { toISODate } from './core/dates';
import { renderCheckin, bindCheckin } from './ui/checkin';
import {
  renderSessionPicker, renderBasketForm, renderLiftForm,
  bindRecordForm, isLiftType, isValidSessionType,
} from './ui/session';
import { renderDashboard, bindDashboard, lastDashboardDays } from './ui/dashboard';
import {
  renderHistory, renderDayDetail, bindDayDetail, isValidMonth, isValidDay,
} from './ui/history';
import { renderWeek } from './ui/week';
import { renderSettings, bindSettings } from './ui/settings';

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
  if (route.name === 'home') return renderDashboard(store, toISODate(new Date()));
  if (route.name === 'checkin') return renderCheckin(store, toISODate(new Date()));
  if (route.name === 'record') {
    // route.param は URL ハッシュ由来の未検証文字列。既知の SessionType で
    // なければ（未指定・手打ちの誤りを含め）種別選択画面にフォールバックする。
    if (!isValidSessionType(route.param)) return renderSessionPicker(store);
    return isLiftType(route.param)
      ? renderLiftForm(store, toISODate(new Date()), route.param)
      : renderBasketForm(store, toISODate(new Date()), route.param);
  }
  if (route.name === 'history') {
    // route.param は URL ハッシュ由来の未検証文字列。record ルートと同じ方針で、
    // 日付・月のどちらの形式でもなければ当月のカレンダーにフォールバックする
    // （例外にしない）。
    if (isValidDay(route.param)) return renderDayDetail(store, route.param, toISODate(new Date()));
    if (isValidMonth(route.param)) return renderHistory(store, route.param);
    return renderHistory(store, toISODate(new Date()).slice(0, 7));
  }
  if (route.name === 'week') return renderWeek(store, toISODate(new Date()));
  if (route.name === 'settings') return renderSettings(store);
  return `<main class="screen" tabindex="-1"><h1 class="label">${route.name}</h1></main>`;
}

function render(route: Route): void {
  app.innerHTML = renderScreen(route) + renderNav(route.name);
  // 画面遷移後、スクリーンリーダーのフォーカスを本文先頭に移す
  const main = app.querySelector('main');
  if (main) (main as HTMLElement).focus();
  // home（ダッシュボード）はグラフのタップと数値テーブル切替の配線が必要。
  // DOM 挿入後に行う。
  // days は直前の renderDashboard が使ったものをそのまま受け取る。
  // ここで computeMetrics をもう一度回すと、1描画で重い計算が2回走る。
  if (route.name === 'home') {
    bindDashboard(app, store, lastDashboardDays());
  }
  // checkin 画面は入力ハンドラの配線が必要。DOM 挿入後に行う。
  if (route.name === 'checkin') {
    bindCheckin(app, store, toISODate(new Date()), () => {});
  }
  // record 画面（種別選択後）も同様。保存後は種別選択画面へ戻し、続けて
  // 別の種目・種別を記録できるようにする（renderLiftForm が再評価されることで
  // lastSetsFor が今回保存したセットを「前回値」として拾えるようにもなる）。
  if (route.name === 'record' && isValidSessionType(route.param)) {
    bindRecordForm(app, store, route.param, () => navigate('record'));
  }
  // history 画面（日別詳細）は削除ボタンの配線が必要。カレンダー表示のときは
  // data-delete を持つ要素が存在しないため、querySelectorAll が空集合になるだけで安全。
  if (route.name === 'history') {
    bindDayDetail(app, store, () => render(currentRoute()));
  }
  // settings 画面は係数・重みフォームとファイル入出力の配線が必要。DOM 挿入後に行う。
  if (route.name === 'settings') {
    bindSettings(app, store, () => render(currentRoute()));
  }
}

render(currentRoute());
onRouteChange(render);
console.log('sessions:', store.sessions.length);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 登録に失敗してもアプリ自体は動く。データはローカルにあるため。
    });
  });
}
