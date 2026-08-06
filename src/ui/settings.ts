import type { SessionType, Store } from '../core/types';
import { DEFAULT_SETTINGS } from '../core/types';
import { saveStore } from '../db/store';
import { exportJson, exportSessionsCsv, importJson } from '../db/io';
import { showToast } from './toast';
import { TYPE_LABELS } from './session';
import { toISODate } from '../core/dates';

// WEIGHT_LABELS はこのファイルにしかない表なので、ここに定義する。
// TYPE_LABELS は session.ts で export 済みのものを使う（設定画面と種別選択画面で
// 同じ種別が違う文言で出るのを避けるため。この表を settings.ts に複製しない）。
const WEIGHT_LABELS: Record<keyof typeof DEFAULT_SETTINGS.readinessWeights, string> = {
  hooper: '主観コンディション', sleepHours: '睡眠時間', cmj: 'ジャンプ能力',
  acwrDeviation: 'ACWR の 1.0 からのずれ', monotony: '単調性',
};

export function renderSettings(store: Store): string {
  const coefs = (Object.keys(TYPE_LABELS) as SessionType[]).map((t) => `
    <div class="cfg-row">
      <label for="k-${t}">${TYPE_LABELS[t]}</label>
      <input class="num" id="k-${t}" name="k-${t}" type="text" inputmode="decimal"
        value="${store.settings.typeCoefficients[t]}" />
    </div>`).join('');

  const weights = (Object.keys(WEIGHT_LABELS) as (keyof typeof WEIGHT_LABELS)[]).map((w) => `
    <div class="cfg-row">
      <label for="w-${w}">${WEIGHT_LABELS[w]}</label>
      <input class="num" id="w-${w}" name="w-${w}" type="text" inputmode="decimal"
        value="${store.settings.readinessWeights[w]}" />
    </div>`).join('');

  return `<main class="screen" tabindex="-1">
    <h1 class="label">設定</h1>

    <h2 class="label section">補正係数</h2>
    <p class="hint">セッション種別ごとの負荷の重み。変更すると過去分もすべて再計算されます。</p>
    <form id="coef-form">${coefs}
      <button type="submit" class="btn primary tap">係数を保存する</button>
      <button type="button" class="btn tap" id="reset-coef">初期値に戻す</button>
    </form>

    <h2 class="label section">レディネスの重み</h2>
    <p class="hint">符号を含めて指定します。負の値は「大きいほどスコアが下がる」項目です。
      測定のない項目の重みは、残る項目に絶対値の比で自動配分されます。</p>
    <form id="weight-form">${weights}
      <button type="submit" class="btn primary tap">重みを保存する</button>
    </form>

    <h2 class="label section">データ</h2>
    <div class="cfg-actions">
      <button type="button" class="btn tap" id="export-json">JSON を書き出す</button>
      <button type="button" class="btn tap" id="export-csv">CSV を書き出す</button>
      <button type="button" class="btn tap" id="import-btn">JSON を読み込む</button>
      <input id="import-file" type="file" accept="application/json,.json" hidden />
    </div>
    <p class="hint">端末ごとにデータは独立しています。機種変更や PC との共有には
      JSON の書き出しと読み込みを使ってください。</p>

    <h2 class="label section">この表示について</h2>
    <p class="hint">
      ACWR は傷害を予測する指標ではありません。負荷の変化率を見るための指標として表示しています。
      本アプリの推奨は提案であり、医療的助言ではありません。体調に不安があるときは
      医療専門職に相談してください。
    </p>
  </main>`;
}

/**
 * a.click() の直後に同期で revokeObjectURL すると、ブラウザによっては
 * ダウンロードが開始する前に URL が無効化され保存に失敗することがある。
 * そのため revoke は setTimeout で次のタスクへ遅らせる。
 */
function download(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function bindSettings(root: HTMLElement, store: Store, onChange: () => void): void {
  root.querySelector('#coef-form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = { ...store.settings.typeCoefficients };
    let bad: string | null = null;
    for (const t of Object.keys(next) as SessionType[]) {
      const v = Number(root.querySelector<HTMLInputElement>(`#k-${t}`)!.value);
      if (!Number.isFinite(v) || v <= 0 || v > 3) { bad = t; break; }
      next[t] = v;
    }
    if (bad) {
      showToast(`${TYPE_LABELS[bad as SessionType]} の係数は 0 より大きく 3 以下の数値で入力してください`);
      root.querySelector<HTMLInputElement>(`#k-${bad}`)!.focus();
      return;
    }
    store.settings = { ...store.settings, typeCoefficients: next };
    saveStore(localStorage, store);
    showToast('係数を保存しました。過去分も再計算されます');
    onChange();
  });

  root.querySelector('#reset-coef')!.addEventListener('click', () => {
    store.settings = {
      ...store.settings,
      typeCoefficients: { ...DEFAULT_SETTINGS.typeCoefficients },
    };
    saveStore(localStorage, store);
    showToast('係数を初期値に戻しました');
    onChange();
  });

  // #coef-form と対称の実装。ブリーフには submit ハンドラが無かったため、
  // このままでは送信ボタンでフォームがデフォルト送信されページがリロードされてしまう
  // （かつ何も保存されない）ので追加した。
  //
  // 重みは絶対値の合計を 1.00 にそろえる必要はない。reallocateWeights（core/readiness.ts）が
  // 実際にスコアを計算する際、測定が揃っている項目の絶対値の合計で正規化するため、
  // ここでは各項目が -1〜1 の範囲であることと、全項目が 0 でないことだけを見ればよい。
  root.querySelector('#weight-form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = { ...store.settings.readinessWeights };
    let bad: string | null = null;
    let sumAbs = 0;
    for (const w of Object.keys(next) as (keyof typeof next)[]) {
      const v = Number(root.querySelector<HTMLInputElement>(`#w-${w}`)!.value);
      if (!Number.isFinite(v) || Math.abs(v) > 1) { bad = w; break; }
      next[w] = v;
      sumAbs += Math.abs(v);
    }
    if (bad) {
      showToast(`${WEIGHT_LABELS[bad as keyof typeof WEIGHT_LABELS]} の重みは -1 から 1 の数値で入力してください`);
      root.querySelector<HTMLInputElement>(`#w-${bad}`)!.focus();
      return;
    }
    if (sumAbs <= 0) {
      showToast('すべての重みが 0 だとレディネスを計算できません。少なくとも1項目に値を入れてください');
      root.querySelector<HTMLInputElement>(`#w-hooper`)!.focus();
      return;
    }
    store.settings = { ...store.settings, readinessWeights: next };
    saveStore(localStorage, store);
    showToast('レディネスの重みを保存しました');
    onChange();
  });

  root.querySelector('#export-json')!.addEventListener('click', () => {
    const stamp = toISODate(new Date());
    download(`${stamp}.baseline.json`, exportJson(store), 'application/json');
  });

  root.querySelector('#export-csv')!.addEventListener('click', () => {
    const stamp = toISODate(new Date());
    download(`${stamp}-sessions.csv`, exportSessionsCsv(store), 'text/csv');
  });

  // hidden の input はフォーカスできず label もフォーカスできないため、
  // キーボードだけでは読み込みボタンを操作できない。そのため通常の button で
  // 受けて、クリックされたら hidden の file input を click() で開く。
  const fileInput = root.querySelector<HTMLInputElement>('#import-file')!;
  root.querySelector('#import-btn')!.addEventListener('click', () => {
    fileInput.click();
  });

  // file.text() は端末側の事情（ファイルが移動・削除された、読み取り権限が
  // 落ちた等）で reject しうる。catch しないと unhandled rejection になり、
  // input.value も戻らないため「押しても何も起きない」状態になる
  // （同じファイルを選び直しても change が発火しない）。
  fileInput.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      input.value = '';
      showToast('ファイルを読み込めませんでした。もう一度選び直してください');
      return;
    }
    // 同じファイルを選び直しても change が発火するよう、常にリセットする。
    // onChange() で DOM ごと差し替わる前に戻しておく。
    input.value = '';

    const result = importJson(text);
    if (!result.ok) {
      showToast(result.error);
      return;
    }
    if (!confirm('現在のデータを読み込んだ内容で置き換えます。よろしいですか。')) return;

    Object.assign(store, result.store);
    saveStore(localStorage, store);
    showToast('データを読み込みました');
    onChange();
  });
}
