import type { ISODate, Score7, Store } from '../core/types';
import { newId } from '../core/id';
import { saveStore } from '../db/store';
import { showToast } from './toast';

const ITEMS = [
  { key: 'sleepQuality', label: '睡眠の質' },
  { key: 'stress', label: 'ストレス' },
  { key: 'soreness', label: '筋肉痛' },
  { key: 'fatigue', label: '疲労感' },
] as const;

/** 前回のチェックインを初期値にする。なければ中央値 4。 */
function defaults(store: Store, date: ISODate) {
  const existing = store.checkins.find((c) => c.date === date);
  if (existing) return existing;
  // 同値で 0 を返さない比較子は Array.sort の契約違反（comparator(x,y) と
  // comparator(y,x) がどちらも 1 になる）。同じ日付のチェックインが複数
  // 紛れ込んだときに順序が実装依存になるため、3値で返す。
  const last = [...store.checkins]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .at(-1);
  return {
    sleepQuality: (last?.sleepQuality ?? 4) as Score7,
    stress: (last?.stress ?? 4) as Score7,
    soreness: (last?.soreness ?? 4) as Score7,
    fatigue: (last?.fatigue ?? 4) as Score7,
    sleepHours: last?.sleepHours ?? 7,
  };
}

export function renderCheckin(store: Store, date: ISODate): string {
  const d = defaults(store, date);
  const sliders = ITEMS.map((it) => `
    <div class="field">
      <label class="row" for="ci-${it.key}">
        <span>${it.label}</span>
        <output class="num" id="ci-${it.key}-out">${d[it.key]}</output><span class="unit">/7</span>
      </label>
      <input class="slider" type="range" id="ci-${it.key}" name="${it.key}"
        min="1" max="7" step="1" value="${d[it.key]}"
        aria-describedby="ci-${it.key}-hint" />
      <p class="hint" id="ci-${it.key}-hint">1 = 非常に良い / 7 = 非常に悪い</p>
    </div>`).join('');

  return `<main class="screen" tabindex="-1">
    <h1 class="label">朝チェックイン</h1>
    <form id="checkin-form">
      ${sliders}
      <div class="field">
        <span class="row"><label for="ci-hours">睡眠時間</label>
          <output class="num" id="ci-hours-out">${d.sleepHours}</output><span class="unit">h</span></span>
        <div class="stepper">
          <button type="button" class="tap" data-step="-0.5" aria-label="睡眠時間を30分減らす">−</button>
          <input class="num" id="ci-hours" type="text" inputmode="decimal"
            value="${d.sleepHours}" readonly />
          <button type="button" class="tap" data-step="0.5" aria-label="睡眠時間を30分増やす">＋</button>
        </div>
      </div>
      <button type="submit" class="btn primary tap">保存する</button>
    </form>
  </main>`;
}

export function bindCheckin(
  root: HTMLElement, store: Store, date: ISODate, onSaved: () => void,
): void {
  const form = root.querySelector<HTMLFormElement>('#checkin-form')!;

  form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const out = root.querySelector(`#ci-${t.id.replace('ci-', '')}-out`);
    if (out) out.textContent = t.value;
  });

  root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
    b.addEventListener('click', () => {
      const input = root.querySelector<HTMLInputElement>('#ci-hours')!;
      const next = Math.min(14, Math.max(0, Number(input.value) + Number(b.dataset.step)));
      input.value = String(next);
      root.querySelector('#ci-hours-out')!.textContent = String(next);
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // 送信ボタンを一時的に disabled にしない。このハンドラは最後まで同期で走るため
    // 二重送信は起こりえず、一方で disabled にするとフォーカス中のボタンがブラーされ、
    // false に戻してもフォーカスは復帰しない（body に落ちる）。キーボードと
    // スクリーンリーダーの利用者が保存のたびに位置を見失うため、何もしないのが正しい。
    const read = (k: string) => Number(form.querySelector<HTMLInputElement>(`#ci-${k}`)!.value) as Score7;
    const next = {
      id: store.checkins.find((c) => c.date === date)?.id ?? newId(),
      date,
      sleepQuality: read('sleepQuality'), stress: read('stress'),
      soreness: read('soreness'), fatigue: read('fatigue'),
      sleepHours: Number(form.querySelector<HTMLInputElement>('#ci-hours')!.value),
      createdAt: new Date().toISOString(),
    };
    store.checkins = [...store.checkins.filter((c) => c.date !== date), next];
    saveStore(localStorage, store);
    showToast('朝チェックインを保存しました');
    onSaved();
  });
}
