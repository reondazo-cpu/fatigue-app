import type { ISODate, LiftSet, Session, SessionType, Store } from '../core/types';
import { newId } from '../core/id';
import { saveStore } from '../db/store';
import { showToast } from './toast';
import { renderRpeGrid } from './rpe';

export const TYPE_LABELS: Record<SessionType, string> = {
  game: '実戦・ゲーム', basketball: 'バスケ練習', skill: 'シューティング・スキル練',
  lift_heavy: 'ウエイト（高強度・低レップ）', lift_volume: 'ウエイト（中〜高レップ）',
  conditioning: 'コンディショニング', recovery: 'リカバリー',
};

const SESSION_TYPES = Object.keys(TYPE_LABELS) as SessionType[];

/** ウエイト系（前回セット構成の複製フォームを使う）種別。 */
const LIFT_TYPES: ReadonlySet<SessionType> = new Set<SessionType>(['lift_heavy', 'lift_volume']);

export function isLiftType(type: SessionType): boolean {
  return LIFT_TYPES.has(type);
}

/**
 * URL のハッシュ（route.param）に由来する未検証の文字列が、既知の
 * SessionType であるかを判定する型ガード。手打ちでハッシュを書き換えられても
 * `TYPE_LABELS[type]` が undefined になって壊れた画面が出るのを防ぐ。
 */
export function isValidSessionType(v: string | undefined): v is SessionType {
  return v !== undefined && (SESSION_TYPES as readonly string[]).includes(v);
}

const JUMP_BANDS = ['〜30', '30〜60', '60〜100', '100+'] as const;
const CONTACT = ['なし', '通常', '激しい'] as const;

/** 種別選択画面。種別ごとに設定済みの補正係数（AU換算用）を併記する。 */
export function renderSessionPicker(store: Store): string {
  const items = SESSION_TYPES.map((t) => `
    <a class="type-item tap" href="#/record/${t}">
      <span>${TYPE_LABELS[t]}</span>
      <span class="num coef">×${store.settings.typeCoefficients[t].toFixed(1)}</span>
    </a>`).join('');
  return `<main class="screen" tabindex="-1">
    <h1 class="label">セッションを記録</h1>
    <p class="hint">種別ごとの補正係数を掛けて共通単位（AU）に換算します。</p>
    <div class="type-list">${items}</div>
  </main>`;
}

/** バスケ・コンディショニング系の入力フォーム（時間・RPE・ジャンプ・接触）。 */
export function renderBasketForm(store: Store, date: ISODate, type: SessionType): string {
  void store; // 現時点では未使用だが、将来種目別の既定値などに使う余地を残すため受け取る
  return `<main class="screen" tabindex="-1">
    <h1 class="label">${TYPE_LABELS[type]}</h1>
    <form id="session-form" data-type="${type}" data-date="${date}">
      <div class="field">
        <label for="s-min">練習時間</label>
        <div class="stepper">
          <button type="button" class="tap" data-min="-15" aria-label="15分減らす">−</button>
          <input class="num" id="s-min" type="text" inputmode="numeric" value="90" />
          <button type="button" class="tap" data-min="15" aria-label="15分増やす">＋</button>
        </div>
      </div>
      ${renderRpeGrid('rpe', null)}
      <div class="field">
        <span class="label">ジャンプ回数</span>
        <div class="chips">${JUMP_BANDS.map((b, i) =>
          `<label class="chip"><input type="radio" name="jump" value="${i}" />
           <span>${b}</span></label>`).join('')}</div>
      </div>
      <div class="field">
        <span class="label">接触の多さ</span>
        <div class="chips">${CONTACT.map((c, i) =>
          `<label class="chip"><input type="radio" name="contact" value="${i}"
           ${i === 1 ? 'checked' : ''} /><span>${c}</span></label>`).join('')}</div>
      </div>
      <button type="submit" class="btn primary tap">保存する</button>
      <p class="hint">RPE は後から編集できます。空のまま保存しても構いません。</p>
    </form>
  </main>`;
}

/** バスケ・コンディショニング系フォームの送信内容を Session として保存する。 */
export function saveSession(store: Store, form: HTMLFormElement): Session {
  const fd = new FormData(form);
  const rpeRaw = fd.get('rpe');
  const rpe = rpeRaw === null ? null : Number(rpeRaw);
  const session: Session = {
    id: newId(),
    date: form.dataset.date!,
    type: form.dataset.type as SessionType,
    durationMin: Number(form.querySelector<HTMLInputElement>('#s-min')!.value),
    rpe,
    rpeRecordedAt: rpe === null ? undefined : new Date().toISOString(),
    jumpBand: fd.get('jump') === null ? undefined : (Number(fd.get('jump')) as 0 | 1 | 2 | 3),
    contactLevel: fd.get('contact') === null ? undefined : (Number(fd.get('contact')) as 0 | 1 | 2),
  };
  store.sessions = [...store.sessions, session];
  saveStore(localStorage, store);
  showToast('セッションを保存しました');
  return session;
}

/** 直近でその種目を行ったセッションのセット構成をそのまま返す。 */
export function lastSetsFor(store: Store, exerciseId: string): LiftSet[] {
  const sessionDate = new Map(store.sessions.map((s) => [s.id, s.date]));
  const candidates = store.liftSets
    .filter((s) => s.exerciseId === exerciseId)
    .sort((a, b) => {
      const da = sessionDate.get(a.sessionId) ?? '';
      const db = sessionDate.get(b.sessionId) ?? '';
      return da < db ? -1 : da > db ? 1 : a.setIndex - b.setIndex;
    });
  const lastSessionId = candidates.at(-1)?.sessionId;
  if (!lastSessionId) return [];
  return candidates.filter((s) => s.sessionId === lastSessionId);
}

type SetValue = { weightKg: number; reps: number };

/** type="number" は使わない（スピナーとホイールスクロールによる誤入力を招くため）。 */
function renderSetRow(index: number, v: SetValue): string {
  return `
    <div class="set-row" data-index="${index}">
      <span class="num set-no">${index + 1}</span>
      <label class="sr-only" for="w-${index}">${index + 1}セット目の重量(kg)</label>
      <input class="num" id="w-${index}" name="weight" type="text"
        inputmode="decimal" value="${v.weightKg}" /><span class="unit">kg</span>
      <label class="sr-only" for="r-${index}">${index + 1}セット目のレップ数</label>
      <input class="num" id="r-${index}" name="reps" type="text"
        inputmode="numeric" value="${v.reps}" /><span class="unit">回</span>
      <button type="button" class="tap remove" aria-label="${index + 1}セット目を削除">×</button>
    </div>`;
}

function renderSetRowsInner(values: SetValue[]): string {
  return values.map((v, i) => renderSetRow(i, v)).join('');
}

/** 種目を選んだ時点で、前回のセット構成を丸ごと複製した行を出す。 */
export function renderSetRows(store: Store, exerciseId: string): string {
  const prev = lastSetsFor(store, exerciseId);
  const values: SetValue[] = prev.length > 0
    ? prev.map((s) => ({ weightKg: s.weightKg, reps: s.reps }))
    : [{ weightKg: 0, reps: 0 }];
  const note = prev.length > 0
    ? `<p class="hint">前回の構成を読み込みました。変更がなければそのまま保存できます。</p>`
    : `<p class="hint">この種目は初回です。</p>`;
  return `<div class="set-rows">${renderSetRowsInner(values)}</div>${note}
    <button type="button" class="btn tap" id="add-set">セットを追加</button>`;
}

/** ウエイト系の入力フォーム（時間・種目選択・セット構成・RPE）。 */
export function renderLiftForm(store: Store, date: ISODate, type: SessionType): string {
  const exercises = store.exercises.filter((e) => !e.isArchived);
  const firstId = exercises[0]?.id ?? '';
  const options = exercises.map((e) => `<option value="${e.id}">${e.name}</option>`).join('');
  return `<main class="screen" tabindex="-1">
    <h1 class="label">${TYPE_LABELS[type]}</h1>
    <form id="session-form" data-type="${type}" data-date="${date}">
      <div class="field">
        <label for="l-min">練習時間</label>
        <div class="stepper">
          <button type="button" class="tap" data-min="-15" aria-label="15分減らす">−</button>
          <input class="num" id="l-min" type="text" inputmode="numeric" value="60" />
          <button type="button" class="tap" data-min="15" aria-label="15分増やす">＋</button>
        </div>
      </div>
      <div class="field">
        <label for="l-exercise">種目</label>
        <select id="l-exercise" name="exerciseId">${options}</select>
      </div>
      <div class="field" id="set-rows-container">${renderSetRows(store, firstId)}</div>
      ${renderRpeGrid('rpe', null)}
      <button type="submit" class="btn primary tap">保存する</button>
      <p class="hint">RPE は後から編集できます。空のまま保存しても構いません。</p>
    </form>
  </main>`;
}

/** ウエイト系フォームの送信内容を Session + LiftSet[] として保存する。 */
export function saveLiftSession(store: Store, form: HTMLFormElement): Session {
  const fd = new FormData(form);
  const rpeRaw = fd.get('rpe');
  const rpe = rpeRaw === null ? null : Number(rpeRaw);
  const sessionId = newId();
  const session: Session = {
    id: sessionId,
    date: form.dataset.date!,
    type: form.dataset.type as SessionType,
    durationMin: Number(form.querySelector<HTMLInputElement>('#l-min')!.value),
    rpe,
    rpeRecordedAt: rpe === null ? undefined : new Date().toISOString(),
  };
  const exerciseId = form.querySelector<HTMLSelectElement>('#l-exercise')?.value ?? '';
  const rows = [...form.querySelectorAll<HTMLElement>('.set-row')];
  const liftSets: LiftSet[] = rows.map((row, i) => {
    const weightKg = Number(row.querySelector<HTMLInputElement>('input[name="weight"]')?.value ?? '0') || 0;
    const reps = Number(row.querySelector<HTMLInputElement>('input[name="reps"]')?.value ?? '0') || 0;
    return { id: newId(), sessionId, exerciseId, setIndex: i, weightKg, reps };
  });

  store.sessions = [...store.sessions, session];
  store.liftSets = [...store.liftSets, ...liftSets];
  saveStore(localStorage, store);
  showToast('セッションを保存しました');
  return session;
}

function currentSetValues(container: HTMLElement): SetValue[] {
  return [...container.querySelectorAll<HTMLElement>('.set-row')].map((row) => ({
    weightKg: Number(row.querySelector<HTMLInputElement>('input[name="weight"]')?.value ?? '0') || 0,
    reps: Number(row.querySelector<HTMLInputElement>('input[name="reps"]')?.value ?? '0') || 0,
  }));
}

/**
 * `#/record` 配下の入力フォームにイベントを配線する。バスケ系・ウエイト系の
 * どちらも `#session-form` の submit を担当し、ウエイト系のときだけ種目選択と
 * セット行の追加・削除も扱う。保存後は onSaved を呼ぶ（呼び出し側が
 * `#/record` へ戻すかどうかを決める）。
 */
export function bindRecordForm(
  root: HTMLElement, store: Store, type: SessionType, onSaved: () => void,
): void {
  const form = root.querySelector<HTMLFormElement>('#session-form')!;
  const lift = isLiftType(type);
  const minInputId = lift ? '#l-min' : '#s-min';

  root.querySelectorAll<HTMLButtonElement>('[data-min]').forEach((b) => {
    b.addEventListener('click', () => {
      const input = form.querySelector<HTMLInputElement>(minInputId)!;
      const next = Math.max(0, Number(input.value) + Number(b.dataset.min));
      input.value = String(next);
    });
  });

  if (lift) {
    const container = root.querySelector<HTMLElement>('#set-rows-container')!;
    const select = root.querySelector<HTMLSelectElement>('#l-exercise')!;

    select.addEventListener('change', () => {
      container.innerHTML = renderSetRows(store, select.value);
    });

    container.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const rowsEl = container.querySelector<HTMLElement>('.set-rows');
      if (!rowsEl) return;

      if (target.closest('#add-set')) {
        const values = currentSetValues(container);
        values.push({ weightKg: 0, reps: 0 });
        rowsEl.innerHTML = renderSetRowsInner(values);
        return;
      }
      const removeBtn = target.closest<HTMLElement>('.remove');
      if (removeBtn) {
        const row = removeBtn.closest<HTMLElement>('.set-row')!;
        const idx = Number(row.dataset.index);
        const values = currentSetValues(container).filter((_, i) => i !== idx);
        rowsEl.innerHTML = renderSetRowsInner(values.length > 0 ? values : [{ weightKg: 0, reps: 0 }]);
      }
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // 送信ボタンを一時的に disabled にしない。このハンドラは最後まで同期で走るため
    // 二重送信は起こりえず、一方で disabled にするとフォーカス中のボタンがブラーされ、
    // false に戻してもフォーカスは復帰しない（キーボード／読み上げ利用者が保存の
    // たびに位置を見失う）。Task 15 と同じ理由でここでも disabled にしない。
    if (lift) saveLiftSession(store, form);
    else saveSession(store, form);
    onSaved();
  });
}
