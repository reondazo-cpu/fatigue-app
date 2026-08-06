# 種目の手入力追加 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ウエイト系の記録フォームで、プリセットにない種目をその場で追加し、そのまま記録に使えるようにする。

**Architecture:** 部位カテゴリの日本語ラベルを `core/volume.ts` に一本化したうえで、`ui/session.ts` の
`renderLiftForm` に追加フォームの HTML を足し、`bindRecordForm` にその配線（開閉・検証・
`store.exercises` への確定保存）を足す。データモデル・永続化層の変更は無い。

**Tech Stack:** TypeScript + Vite（既存プロジェクトのまま）。vitest。DOM は jsdom を使わず、
文字列レベルの `render*` 関数のみ自動テストする（既存方針）。

参照する設計書: `docs/superpowers/specs/2026-08-06-custom-exercise-design.md`

## Global Constraints

- 保存・追加ボタンを `disabled` にしない（`disabled` はフォーカスを body に落とし、`false` に
  戻しても復帰しない。このプロジェクトで実際に踏んだバグ）
- 入力・操作要素の `font-size` は16px以上、タップ領域は44×44以上
- ID は `newId()`（`src/core/id.ts`）を使う。`crypto.randomUUID()` を直接使わない
- CSS は `src/ui/tokens.css` に集約する（画面ごとの CSS ファイルを作らない）
- `saveStore` の戻り値は無視してよい（`main.ts` の `setSaveErrorHandler` が失敗を拾う）
- DOM に依存するコード（`bind*` 関数など）の自動テストは書かない（jsdom 未導入）。
  ブラウザでの検証は実装者ではなくコントローラが行う。実装者は開発サーバを起動しない
- 既存のテストを緩めたり削除したりしない。実装が明らかに間違っている場合のみ実装側を直す
- ユーザーの自由入力を `innerHTML` に埋め込むときは `escapeHtml`（`src/ui/html.ts`）を通す。
  `document.createElement` + `.value`/`.textContent` で組み立てる場合は元々安全なので不要

---

### Task 1: 部位カテゴリの日本語ラベルを volume.ts に一本化する

現在 `src/ui/week.ts` にしか存在しない部位カテゴリの日本語ラベル（`CAT_LABELS`）を、
`src/core/volume.ts` から `CATEGORY_LABELS` として export し直す。このアプリは過去に同種の
ラベル重複（`TYPE_LABELS` が2箇所にあり文言が食い違った）を踏んでいるため、今回の機能で
同じラベルが2箇所目（`session.ts`）に必要になる前に、1箇所にまとめる。

**Files:**
- Modify: `src/core/volume.ts`
- Modify: `src/ui/week.ts`
- Test: `tests/volume.test.ts`
- Test: `tests/week.test.ts`

**Interfaces:**
- Produces: `CATEGORY_LABELS: Record<ExerciseCategory, string>`（`src/core/volume.ts`）

- [ ] **Step 1: `CATEGORY_LABELS` の失敗するテストを書く**

`tests/volume.test.ts` の先頭 import を次のように変更する（`CATEGORY_LABELS` を追加）:

```ts
import {
  CATEGORIES, CATEGORY_LABELS, volumeLoad, estimated1RM, volumeByCategory, lowerBodyVolume,
} from '../src/core/volume';
```

同じファイルの末尾に以下を追加する:

```ts
describe('CATEGORY_LABELS', () => {
  it('CATEGORIES の9件すべてに日本語ラベルを持つ', () => {
    expect(Object.keys(CATEGORY_LABELS).sort()).toEqual([...CATEGORIES].sort());
  });

  it('代表的なカテゴリの文言が正しい', () => {
    expect(CATEGORY_LABELS.quad).toBe('大腿四頭筋');
    expect(CATEGORY_LABELS.other).toBe('その他');
  });
});
```

- [ ] **Step 2: テストが失敗することを確認する**

Run: `npx vitest run tests/volume.test.ts`
Expected: FAIL（`CATEGORY_LABELS` が `volume.ts` から export されていないため、
import 解決エラーまたは `undefined` に対するプロパティアクセスで失敗する）

- [ ] **Step 3: `CATEGORY_LABELS` を実装する**

`src/core/volume.ts` の `CATEGORIES` の直後に追加する:

```ts
export const CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  quad: '大腿四頭筋', hamstring: 'ハムストリング', glute: '臀部', calf: '下腿',
  upper_push: '上肢プッシュ', upper_pull: '上肢プル', core: '体幹',
  full: '全身', other: 'その他',
};
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npx vitest run tests/volume.test.ts`
Expected: PASS

- [ ] **Step 5: 週次画面の部位別ボリューム表示に、リファクタ前の回帰テストを足す**

現状 `renderWeek` の部位別ボリューム表示（`.vl-row` / `.vl-name`）を検証するテストが
1件も無い。`CAT_LABELS` を消す前に、表示文言を固定する安全網として追加する。

`tests/week.test.ts` の末尾に以下を追加する:

```ts
describe('renderWeek の部位別ボリューム表示', () => {
  it('カテゴリの日本語ラベルが CATEGORY_LABELS の文言で出る', () => {
    const st: Store = {
      ...emptyStore(),
      sessions: [s(FIRST, 'lift_heavy', 6, 60)],
      exercises: [{ id: 'sq', name: 'バックスクワット', category: 'quad', isArchived: false }],
      liftSets: [
        { id: 'l1', sessionId: `${FIRST}-lift_heavy`, exerciseId: 'sq', setIndex: 0, weightKg: 100, reps: 5 },
      ],
    };
    const html = renderWeek(st, TODAY);
    expect(html).toContain('大腿四頭筋');
  });
});
```

- [ ] **Step 6: このテストが（リファクタ前の実装のまま）通ることを確認する**

Run: `npx vitest run tests/week.test.ts`
Expected: PASS（`week.ts` の既存の `CAT_LABELS` がまだ生きているため、リファクタ前でも通る。
この時点で通ることを確認しておくのが、次のリファクタの安全網になる）

- [ ] **Step 7: `week.ts` を `CATEGORY_LABELS` に載せ替える**

`src/ui/week.ts` の以下のブロックを:

```ts
import type { ExerciseCategory, ISODate, SessionType, Store } from '../core/types';
import { computeMetrics, MIN_DAYS_FOR_MONOTONY } from '../core/metrics';
import { sessionLoad } from '../core/load';
import { CATEGORIES, volumeByCategory } from '../core/volume';
import { LIFT_TYPES } from './session';

const CAT_LABELS: Record<ExerciseCategory, string> = {
  quad: '大腿四頭筋', hamstring: 'ハムストリング', glute: '臀部', calf: '下腿',
  upper_push: '上肢プッシュ', upper_pull: '上肢プル', core: '体幹',
  full: '全身', other: 'その他',
};
```

次に置き換える（`CAT_LABELS` の定義を削除し、import に `CATEGORY_LABELS` を追加）:

```ts
import type { ISODate, SessionType, Store } from '../core/types';
import { computeMetrics, MIN_DAYS_FOR_MONOTONY } from '../core/metrics';
import { sessionLoad } from '../core/load';
import { CATEGORIES, CATEGORY_LABELS, volumeByCategory } from '../core/volume';
import { LIFT_TYPES } from './session';
```

（`ExerciseCategory` 型は `CAT_LABELS` の型注釈にしか使っていなかったため、import からも削除する）

さらに、同ファイル内の唯一の使用箇所を置き換える:

```ts
      <span class="vl-name">${CAT_LABELS[c]}</span>
```

```ts
      <span class="vl-name">${CATEGORY_LABELS[c]}</span>
```

- [ ] **Step 8: 全テストと型チェックを実行する**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全テスト PASS（Step 1・5 で追加した2件を含む）、tsc は0件

- [ ] **Step 9: コミット**

```bash
git add src/core/volume.ts src/ui/week.ts tests/volume.test.ts tests/week.test.ts
git commit -m "refactor: 部位カテゴリの日本語ラベルを volume.ts に一本化する"
```

---

### Task 2: 種目追加フォームの描画と入力検証を書く

`renderLiftForm` に「＋ 新しい種目を追加」トグルと、名前・カテゴリ入力を持つ追加フォームの
HTML を足す。あわせて、種目名の検証だけを担う純粋関数 `normalizeExerciseName` を書く
（DOM を触らないので自動テストできる。実際の保存・DOM 配線は Task 3）。

**Files:**
- Modify: `src/ui/session.ts`
- Test: `tests/session.test.ts`

**Interfaces:**
- Consumes: `CATEGORIES`, `CATEGORY_LABELS`（Task 1、`src/core/volume.ts`）
- Produces:
  - `normalizeExerciseName(raw: string): string | null`（`src/ui/session.ts`）
  - `renderLiftForm` の出力に以下の要素が追加される:
    `#add-exercise-toggle`（`aria-expanded` 属性つきボタン）、
    `#add-exercise-form`（既定で `hidden`）、`#new-ex-name`（テキスト入力）、
    `#new-ex-category`（`CATEGORIES` の9件を選択肢に持つセレクト。既定選択は `other`）、
    `#add-exercise-confirm`、`#add-exercise-cancel`（ボタン）

- [ ] **Step 1: `normalizeExerciseName` の失敗するテストを書く**

`tests/session.test.ts` の import に `normalizeExerciseName` を追加する:

```ts
import {
  renderSessionPicker, renderBasketForm, renderLiftForm, renderSetRows,
  lastSetsFor, isLiftType, isValidSessionType, normalizeExerciseName,
} from '../src/ui/session';
```

ファイル末尾に以下を追加する:

```ts
describe('normalizeExerciseName', () => {
  it('前後の空白を取り除く', () => {
    expect(normalizeExerciseName('  ケーブルクランチ  ')).toBe('ケーブルクランチ');
  });

  it('空文字は null を返す', () => {
    expect(normalizeExerciseName('')).toBeNull();
  });

  it('空白だけの入力は null を返す', () => {
    expect(normalizeExerciseName('   ')).toBeNull();
  });

  it('前後に空白がなければそのまま返す', () => {
    expect(normalizeExerciseName('サイドプランク')).toBe('サイドプランク');
  });
});
```

- [ ] **Step 2: テストが失敗することを確認する**

Run: `npx vitest run tests/session.test.ts`
Expected: FAIL（`normalizeExerciseName` が `session.ts` から export されていない）

- [ ] **Step 3: `normalizeExerciseName` を実装する**

`src/ui/session.ts` の `readDurationMin` 関数の直後に追加する:

```ts
/**
 * 種目名を検証する。前後の空白を取り除き、空文字なら null を返す
 * （保存しない、という意味で使う）。
 */
export function normalizeExerciseName(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npx vitest run tests/session.test.ts`
Expected: PASS

- [ ] **Step 5: `renderLiftForm` の追加 UI マークアップの失敗するテストを書く**

`tests/session.test.ts` の先頭に以下の import を追加する:

```ts
import { CATEGORIES } from '../src/core/volume';
```

`describe('renderLiftForm', ...)` ブロックの直後（`describe('lastSetsFor', ...)` の直前）に、
新しい describe ブロックを追加する:

```ts
describe('renderLiftForm（種目の追加UI）', () => {
  it('種目追加トグルと、閉じた状態の追加フォームを含む', () => {
    const html = renderLiftForm(emptyStore(), '2026-08-05', 'lift_heavy');
    expect(html).toMatch(/id="add-exercise-toggle"[^>]*aria-expanded="false"/);
    expect(html).toMatch(/id="add-exercise-form"[^>]*hidden/);
    expect(html).toContain('id="new-ex-name"');
    expect(html).toContain('id="new-ex-category"');
    expect(html).toContain('id="add-exercise-confirm"');
    expect(html).toContain('id="add-exercise-cancel"');
  });

  it('部位カテゴリの選択肢が CATEGORIES と同じ9件、既定選択は「その他」', () => {
    const html = renderLiftForm(emptyStore(), '2026-08-05', 'lift_heavy');
    const match = html.match(/<select id="new-ex-category">([\s\S]*?)<\/select>/);
    expect(match).not.toBeNull();
    const options = [...match![1].matchAll(/<option value="([a-z_]+)"( selected)?>/g)];
    expect(options.map((o) => o[1])).toEqual(CATEGORIES);
    expect(options.filter((o) => o[2]).map((o) => o[1])).toEqual(['other']);
  });
});
```

- [ ] **Step 6: テストが失敗することを確認する**

Run: `npx vitest run tests/session.test.ts`
Expected: FAIL（`renderLiftForm` の出力にまだ `add-exercise-*` の要素が無い）

- [ ] **Step 7: `renderLiftForm` に追加 UI を実装する**

`src/ui/session.ts` 先頭の import に `CATEGORIES, CATEGORY_LABELS` を追加する:

```ts
import { CATEGORIES, CATEGORY_LABELS } from '../core/volume';
```

`renderLiftForm` 関数全体を次で置き換える:

```ts
/** ウエイト系の入力フォーム（時間・種目選択・セット構成・RPE）。 */
export function renderLiftForm(store: Store, date: ISODate, type: SessionType): string {
  const exercises = store.exercises.filter((e) => !e.isArchived);
  const firstId = exercises[0]?.id ?? '';
  const options = exercises
    .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)}</option>`)
    .join('');
  const categoryOptions = CATEGORIES
    .map((c) => `<option value="${c}"${c === 'other' ? ' selected' : ''}>${CATEGORY_LABELS[c]}</option>`)
    .join('');
  return `<main class="screen" tabindex="-1">
    <h1 class="label">${TYPE_LABELS[type]}</h1>
    <form id="session-form" data-type="${type}" data-date="${date}">
      <div class="field">
        <label for="l-min">練習時間</label>
        <div class="stepper">
          <button type="button" class="tap" data-min="-15" aria-label="15分減らす">−</button>
          <input class="num" id="l-min" type="text" inputmode="numeric" value="${DEFAULT_LIFT_MIN}" />
          <button type="button" class="tap" data-min="15" aria-label="15分増やす">＋</button>
        </div>
      </div>
      <div class="field">
        <label for="l-exercise">種目</label>
        <select id="l-exercise" name="exerciseId">${options}</select>
        <button type="button" class="btn-flat exercise-add-toggle tap" id="add-exercise-toggle"
          aria-expanded="false">＋ 新しい種目を追加</button>
        <div class="exercise-add" id="add-exercise-form" hidden>
          <label class="sr-only" for="new-ex-name">新しい種目名</label>
          <input id="new-ex-name" type="text" placeholder="種目名" />
          <label class="sr-only" for="new-ex-category">部位カテゴリ</label>
          <select id="new-ex-category">${categoryOptions}</select>
          <div class="exercise-add-actions">
            <button type="button" class="btn tap" id="add-exercise-confirm">追加</button>
            <button type="button" class="btn-flat tap" id="add-exercise-cancel">キャンセル</button>
          </div>
        </div>
      </div>
      <div class="field" id="set-rows-container">${renderSetRows(store, firstId)}</div>
      ${renderRpeGrid('rpe', null)}
      <button type="submit" class="btn primary tap">保存する</button>
      <p class="hint">RPE は空のまま保存しても構いません。あとから履歴の日別詳細で入力できます。</p>
    </form>
  </main>`;
}
```

- [ ] **Step 8: テストが通ることを確認する**

Run: `npx vitest run tests/session.test.ts`
Expected: PASS（Step 1・5 で追加した分を含め全件）

- [ ] **Step 9: 既存の全テストと型チェックを実行する**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全テスト PASS、tsc は0件（既存の「プリセット種目すべてが選択肢に出る」テストなど、
`#l-exercise` の中身を検証するテストが変わらず通ることを確認する）

- [ ] **Step 10: コミット**

```bash
git add src/ui/session.ts tests/session.test.ts
git commit -m "feat: 種目追加フォームの描画と入力検証を追加"
```

---

### Task 3: 種目追加をフォームに配線する

Task 2 で描画した要素（トグル・入力欄・追加/キャンセルボタン）に実際の動作を配線する。
押すと `store.exercises` に確定保存し、種目セレクトへ反映してセット行を再描画する。
DOM 配線のため自動テストは書かない（Global Constraints を参照）。この Task の完了確認は
型チェックと既存テストスイートの green のみで、実際の動作確認はコントローラがブラウザで行う。

**Files:**
- Modify: `src/ui/session.ts`
- Modify: `src/ui/tokens.css`

**Interfaces:**
- Consumes: `normalizeExerciseName`, `renderSetRows`（Task 2 / 既存の `src/ui/session.ts`）、
  `newId`（`src/core/id.ts`）、`saveStore`（`src/db/store.ts`）、`showToast`（`src/ui/toast.ts`）
- Produces: なし（`bindRecordForm` の外部シグネチャは変わらない。DOM 配線の追加のみ）

- [ ] **Step 1: 型 import に `Exercise` / `ExerciseCategory` を追加する**

`src/ui/session.ts` 先頭の型 import を:

```ts
import type { ISODate, LiftSet, Session, SessionType, Store } from '../core/types';
```

次で置き換える:

```ts
import type { Exercise, ExerciseCategory, ISODate, LiftSet, Session, SessionType, Store } from '../core/types';
```

- [ ] **Step 2: `bindRecordForm` に配線を追加し、`bindExerciseAdd` を新設する**

`src/ui/session.ts` の `bindRecordForm` 関数全体を次で置き換える
（`if (lift) { ... }` ブロックの末尾に `bindExerciseAdd(root, store, select, container);`
を1行追加するだけで、他は既存のまま）:

```ts
export function bindRecordForm(
  root: HTMLElement, store: Store, type: SessionType, onSaved: () => void,
): void {
  const form = root.querySelector<HTMLFormElement>('#session-form')!;
  const lift = isLiftType(type);
  const minInputId = lift ? '#l-min' : '#s-min';
  const defaultMin = lift ? DEFAULT_LIFT_MIN : DEFAULT_BASKET_MIN;

  root.querySelectorAll<HTMLButtonElement>('[data-min]').forEach((b) => {
    b.addEventListener('click', () => {
      const input = form.querySelector<HTMLInputElement>(minInputId)!;
      const current = Number(input.value);
      // 全角数字や単位つきの文字列が入っていると Number() は NaN になる。
      // そのまま加算すると "NaN" を書き戻してしまい、以後 ± を何度押しても
      // NaN のままで復帰できなくなるため、既定の分数から数え直す。
      const from = Number.isFinite(current) ? current : defaultMin;
      const next = Math.max(0, from + Number(b.dataset.min));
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

    bindExerciseAdd(root, store, select, container);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // 送信ボタンを一時的に disabled にしない。このハンドラは最後まで同期で走るため
    // 二重送信は起こりえず、一方で disabled にするとフォーカス中のボタンがブラーされ、
    // false に戻してもフォーカスは復帰しない（キーボード／読み上げ利用者が保存の
    // たびに位置を見失う）。Task 15 と同じ理由でここでも disabled にしない。
    //
    // 練習時間が不正なときは save 側が null を返す（トーストを出して該当欄に
    // フォーカスを戻している）。ここで onSaved() を呼ぶと画面が種別選択へ
    // 戻ってしまい入力内容が消えるので、フォームに留まる。
    const saved = lift ? saveLiftSession(store, form) : saveSession(store, form);
    if (saved === null) return;
    onSaved();
  });
}

/**
 * 種目の手入力追加。トグルボタンで開閉し、「追加」を押すと store.exercises に
 * 確定保存して種目セレクトへ反映する（そのセッション自体を保存しなくても、
 * 次回からすぐ選べるようにするため）。開閉・キャンセル・追加成功のいずれも
 * closeAddForm に集約し、フォーカスは必ずトグルボタンへ戻す（保存ボタンを
 * disabled にしないのと同じ理由で、フォーカスの行き先を失わせないため）。
 */
function bindExerciseAdd(
  root: HTMLElement, store: Store, select: HTMLSelectElement, setRowsContainer: HTMLElement,
): void {
  const toggle = root.querySelector<HTMLButtonElement>('#add-exercise-toggle')!;
  const addForm = root.querySelector<HTMLElement>('#add-exercise-form')!;
  const nameInput = root.querySelector<HTMLInputElement>('#new-ex-name')!;
  const categorySelect = root.querySelector<HTMLSelectElement>('#new-ex-category')!;

  const resetInputs = () => {
    nameInput.value = '';
    categorySelect.value = 'other';
  };

  const closeAddForm = () => {
    addForm.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  };

  toggle.addEventListener('click', () => {
    const opening = addForm.hidden;
    addForm.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
    if (opening) nameInput.focus();
    else toggle.focus();
  });

  root.querySelector<HTMLButtonElement>('#add-exercise-cancel')!.addEventListener('click', () => {
    resetInputs();
    closeAddForm();
  });

  root.querySelector<HTMLButtonElement>('#add-exercise-confirm')!.addEventListener('click', () => {
    const name = normalizeExerciseName(nameInput.value);
    if (name === null) {
      showToast('種目名を入力してください');
      nameInput.focus();
      return;
    }
    const exercise: Exercise = {
      id: newId(), name, category: categorySelect.value as ExerciseCategory, isArchived: false,
    };
    store.exercises = [...store.exercises, exercise];
    saveStore(localStorage, store);
    showToast('種目を追加しました');

    // innerHTML ではなく DOM プロパティで組み立てるため、種目名のエスケープは不要
    // （textContent はテキストとしてそのまま挿入され、HTML として解釈されない）。
    const option = document.createElement('option');
    option.value = exercise.id;
    option.textContent = exercise.name;
    select.appendChild(option);
    select.value = exercise.id;
    setRowsContainer.innerHTML = renderSetRows(store, exercise.id);

    resetInputs();
    closeAddForm();
  });
}
```

- [ ] **Step 3: CSS を追加する**

`src/ui/tokens.css` の `/* ---- session.ts 用 ---- */` セクション内、`.field select { ... }`
ルールの直後に追加する:

```css
.exercise-add-toggle { border-top:none; margin-top:8px; }
.exercise-add { margin-top:10px; display:grid; gap:8px; }
.exercise-add input[type="text"] {
  display:block; width:100%; height:48px; padding:0 12px;
  background:var(--plate); color:var(--ink);
  border:1px solid var(--edge); border-radius:var(--r);
}
.exercise-add-actions { display:flex; gap:8px; }
.exercise-add-actions .btn { flex:1; }
```

- [ ] **Step 4: 型チェックと既存テストスイートを実行する**

Run: `npx tsc --noEmit && npx vitest run`
Expected: tsc 0件、テスト全件 PASS（Task 1・2 で追加した分を含め、既存分から1件も減らない）

- [ ] **Step 5: `npm run build` を実行する**

Run: `npm run build`
Expected: ビルド成功

- [ ] **Step 6: コミット**

```bash
git add src/ui/session.ts src/ui/tokens.css
git commit -m "feat: 種目追加フォームを配線する（永続化・セレクト反映・フォーカス管理）"
```

- [ ] **Step 7: ブラウザで検証する（コントローラが行う。実装者はここをスキップする）**

`npm run dev` を起動し、`#/record/lift_heavy` を開く。

1. 「＋ 新しい種目を追加」を押すとフォームが開き、種目名の入力欄にフォーカスが移ること
2. 空欄のまま「追加」を押すとトースト「種目名を入力してください」が出て、フォームは閉じず
   フォーカスが入力欄に戻ること
3. 種目名に「ケーブルクランチ」、カテゴリに「体幹」を選んで「追加」を押すと:
   - トースト「種目を追加しました」が出ること
   - 種目セレクトの末尾に「ケーブルクランチ」が追加され、選択状態になっていること
   - セット行が「この種目は初回です。」の1行（重量0・レップ0）で再描画されること
   - 追加フォームが閉じ、フォーカスが「＋ 新しい種目を追加」ボタンに戻ること
4. 再度トグルを押すとフォームが開閉すること（キャンセルを押さなくても閉じられる）
5. 「キャンセル」を押すと入力内容が破棄されてフォームが閉じ、種目セレクトの選択は変わらないこと
6. 追加した種目を選んで通常どおりセッション（セット・RPE込み）を保存できること。
   保存後、履歴の日別詳細に反映されること
7. リロード後も追加した種目が種目セレクトに残っていること（`localStorage` に永続化されている）
8. トグルボタン・追加ボタン・キャンセルボタン・種目名入力欄・カテゴリ選択のタップ領域が
   44×44以上、font-size が16px未満でないこと
9. 週次画面で、追加した種目（体幹カテゴリ）に負荷を記録した場合に部位別ボリュームへ
   正しく反映されること（`大腿四頭筋` ではなく `体幹` の行に乗ること）
10. コンソールエラーが0件、横スクロールが無いこと
11. dark / light 両テーマで、追加フォームの文字が背景に対して読めること

---
