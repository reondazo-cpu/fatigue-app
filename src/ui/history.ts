import type { ISODate, Store } from '../core/types';
import { computeMetrics } from '../core/metrics';
import { addDays, eachDay, toISODate, weekdayJa } from '../core/dates';
import { saveStore } from '../db/store';
import { showToast } from './toast';
import { TYPE_LABELS } from './session';

/** 負荷を 0〜4 の5段階に量子化する。最大値はその月の最大負荷。 */
function level(load: number, max: number): number {
  if (load <= 0) return 0;
  return Math.min(4, Math.ceil((load / Math.max(max, 1)) * 4));
}

/** その月の末日を返す。 */
export function lastDayOfMonth(month: string): ISODate {
  const [y, m] = month.split('-').map(Number);
  const nextMonthFirst = m === 12
    ? `${y! + 1}-01-01`
    : `${y}-${String(m! + 1).padStart(2, '0')}-01`;
  return addDays(nextMonthFirst, -1);
}

/**
 * `#/history` の param が「YYYY-MM」形式で、かつ月が 01〜12 の範囲内かを判定する。
 * URL ハッシュ由来の未検証文字列を main.ts でルーティングする前に確認するため export する。
 */
export function isValidMonth(v: string | undefined): v is string {
  if (v === undefined) return false;
  const m = /^(\d{4})-(\d{2})$/.exec(v);
  if (!m) return false;
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12;
}

/**
 * `#/history` の param が「YYYY-MM-DD」形式で、かつ実在する日付かを判定する。
 * db/store.ts の isValidISODate と同じ考え方（Date に変換して読み戻し、
 * 入力と一致するかで実在性を確認する）だが、公開関数がないためここで独立に持つ。
 */
export function isValidDay(v: string | undefined): v is ISODate {
  if (v === undefined) return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  if (Number.isNaN(t)) return false;
  const dt = new Date(t);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function renderHistory(store: Store, month: string): string {
  const first = `${month}-01`;
  const lastDay = lastDayOfMonth(month);
  const days = computeMetrics(store, toISODate(new Date()))
    .filter((d) => d.date.startsWith(month));
  const max = Math.max(0, ...days.map((d) => d.load));
  const byDate = new Map(days.map((d) => [d.date, d]));

  const cells = eachDay(first, lastDay).map((date) => {
    const m = byDate.get(date);
    const lv = m ? level(m.load, max) : 0;
    return `<a class="cal-cell lv${lv} tap" href="#/history/${date}"
      aria-label="${date} 負荷 ${m ? Math.round(m.load) : 0} AU">
      <span class="cal-d num">${Number(date.slice(-2))}</span>
      <span class="cal-v num">${m && m.load > 0 ? Math.round(m.load) : ''}</span>
    </a>`;
  }).join('');

  return `<main class="screen" tabindex="-1">
    <h1 class="label">履歴 ${month.replace('-', '年')}月</h1>
    <div class="cal-nav">
      <a class="btn tap" href="#/history/${addDays(first, -1).slice(0, 7)}">前の月</a>
      <a class="btn tap" href="#/history/${addDays(lastDay, 1).slice(0, 7)}">次の月</a>
    </div>
    <div class="cal">${cells}</div>
    <p class="hint">色の濃さは日次負荷の大きさ。数値も併記しています。</p>
  </main>`;
}

export function renderDayDetail(store: Store, date: ISODate, today: ISODate): string {
  const sessions = store.sessions.filter((s) => s.date === date);
  const checkin = store.checkins.find((c) => c.date === date);

  if (sessions.length === 0 && !checkin) {
    return `<main class="screen" tabindex="-1">
      <h1 class="label">${date} (${weekdayJa(date)})</h1>
      <div class="empty">
        <p class="empty-title">この日は記録なし</p>
        ${date === today
          ? `<a class="btn primary tap" href="#/record">この日の記録を追加</a>`
          : `<p class="hint">記録の追加は当日のみです。</p>`}
      </div>
    </main>`;
  }

  const rows = sessions.map((s) => `
    <li class="rec">
      <div>
        <span class="rec-type">${TYPE_LABELS[s.type]}</span>
        <span class="num rec-detail">${s.durationMin}分 · RPE ${s.rpe ?? '未入力'}</span>
      </div>
      <button class="danger tap" data-delete="${s.id}"
        aria-label="このセッションを削除">削除</button>
    </li>`).join('');

  return `<main class="screen" tabindex="-1">
    <h1 class="label">${date} (${weekdayJa(date)})</h1>
    ${checkin ? `<p class="hint">Hooper 合計 ${
      checkin.sleepQuality + checkin.stress + checkin.soreness + checkin.fatigue
    } / 睡眠 ${checkin.sleepHours}h</p>` : ''}
    ${sessions.length > 0 ? `<ul class="rec-list">${rows}</ul>` : ''}
  </main>`;
}

let undoTimer: number | undefined;

/** 削除は確認を挟み、5秒間だけ取り消せるようにする。 */
export function deleteSessionWithUndo(
  store: Store, id: string, onChange: () => void,
): void {
  const target = store.sessions.find((s) => s.id === id);
  if (!target) return;
  if (!confirm('このセッションを削除しますか。5秒間は取り消せます。')) return;

  const removedSets = store.liftSets.filter((s) => s.sessionId === id);
  store.sessions = store.sessions.filter((s) => s.id !== id);
  store.liftSets = store.liftSets.filter((s) => s.sessionId !== id);
  saveStore(localStorage, store);
  onChange();

  // 連続で削除されたときに #undo が重複生成されたり、先発のトーストの
  // cleanup が後発のタイマーを clearTimeout してしまわないよう、
  // 新しいトーストを作る前に既存の #undo とタイマーを必ず片付ける。
  document.getElementById('undo')?.remove();
  window.clearTimeout(undoTimer);

  const toast = document.createElement('div');
  toast.id = 'undo';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = `<span>セッションを削除しました</span>
    <button type="button" class="tap" id="undo-btn">取り消す</button>`;
  document.body.appendChild(toast);

  const cleanup = () => { toast.remove(); window.clearTimeout(undoTimer); };
  toast.querySelector('#undo-btn')!.addEventListener('click', () => {
    store.sessions = [...store.sessions, target];
    store.liftSets = [...store.liftSets, ...removedSets];
    saveStore(localStorage, store);
    cleanup();
    onChange();
    showToast('削除を取り消しました');
  });
  undoTimer = window.setTimeout(cleanup, 5000);
}

/** 日別詳細画面の削除ボタンを配線する。onChange は削除・取り消しのたびに呼ばれる。 */
export function bindDayDetail(root: HTMLElement, store: Store, onChange: () => void): void {
  root.querySelectorAll<HTMLButtonElement>('button[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteSessionWithUndo(store, btn.dataset.delete!, onChange);
    });
  });
}
