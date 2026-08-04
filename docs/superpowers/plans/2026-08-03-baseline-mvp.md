# BASELINE MVP 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** バスケとウエイトの負荷を共通単位で合算し、急性負荷と慢性負荷の関係から翌日の調整判断を出す PWA を、記録から公開まで動く状態で作る。

**Architecture:** 計算は `src/core/` の純関数に隔離する。DOM も localStorage も現在時刻も参照せず、引数で受け取って値を返すだけにする。永続化は `src/db/`、描画は `src/ui/` が担い、core を一方向に利用する。日次メトリクスは保存せず、起動時に生ログから全期間を再計算する。

**Tech Stack:** Vite 5 / TypeScript 5 / Vitest 2 / 素の DOM（フレームワークなし）/ localStorage / Service Worker / GitHub Pages

## Global Constraints

仕様書 `docs/superpowers/specs/2026-08-03-fatigue-app-design.md` の全項目に従う。以下は全タスクに暗黙に適用される。

- 日付は `"2026-08-03"` 形式の文字列。**タイムゾーン変換を一切行わない**
- `src/core/` は DOM・localStorage・`Date.now()` を参照しない。現在日付が要るときは引数で受け取る
- 標準偏差は **母標準偏差（n で割る）**
- Zスコアは sd が 0 のとき **0** を返す
- λ_acute = `0.25`、λ_chronic = `0.069`（この定数値をそのまま使う）
- ACWR 判定帯: `<0.8` 負荷不足 / `0.8以上1.3以下` 適正 / `1.3超1.5以下` 増加が速い / `>1.5` 過負荷リスク
- ACWR が null になる条件: 最古の記録日から当日までの**暦日**が 28 未満、または chronic ≤ 0
- 補正係数 k 初期値: game 1.2 / basketball 1.0 / skill 0.8 / lift_heavy 1.1 / lift_volume 1.0 / conditioning 0.9 / recovery 0.5
- レディネス重み初期値: hooper −0.30 / sleepHours 0.20 / cmj 0.25 / acwrDeviation −0.15 / monotony −0.10
- 色は仕様書 §7.1 のトークンのみ使う。コンポーネントに生の hex を書かない
- 状態は色だけで示さず、必ずテキストラベルを併記する
- タッチ目標 44px 以上、隣接する目標の間隔 8px 以上、入力欄は 16px 以上
- z-index は 0 / 10 / 20 / 30 / 40 / 60 の6値のみ使う
- 絵文字をアイコンに使わない。インライン SVG を使う
- 数値表示は `font-variant-numeric: tabular-nums`
- `prefers-reduced-motion: reduce` で全アニメーションを止める
- 各タスクの最後に必ずコミットする

---

### Task 1: プロジェクト雛形と型定義

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`
- Create: `src/core/types.ts`
- Test: `tests/types.test.ts`

**Interfaces:**
- Consumes: なし
- Produces: `ISODate`, `SessionType`, `ExerciseCategory`, `Checkin`, `Session`, `LiftSet`, `Exercise`, `JumpTest`, `Override`, `Settings`, `Store`, `DEFAULT_SETTINGS`

- [ ] **Step 1: 雛形を作る**

`fatigue-app/` で実行する。

```bash
npm init -y
npm i -D vite@^5 typescript@^5 vitest@^2 @types/node
```

`package.json` の `scripts` を次に差し替える。`"type": "module"` も追加する。

```json
{
  "type": "module",
  "scripts": {
    "dev": "vite --host 127.0.0.1",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vitest/globals"]
  },
  "include": ["src", "tests"]
}
```

`vite.config.ts`:

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  test: { globals: true, environment: 'node' },
});
```

`index.html`:

```html
<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>BASELINE</title>
</head>
<body>
<div id="app"></div>
<script type="module" src="/src/main.ts"></script>
</body>
</html>
```

`src/main.ts` は仮に `console.log('baseline')` の1行だけ置く。

- [ ] **Step 2: 型を書く**

`src/core/types.ts` — 仕様書 §5 の型をそのまま書き起こす。

```ts
export type ISODate = string; // "2026-08-03"

export type SessionType =
  | 'game' | 'basketball' | 'skill'
  | 'lift_heavy' | 'lift_volume' | 'conditioning' | 'recovery';

export type ExerciseCategory =
  | 'quad' | 'hamstring' | 'glute' | 'calf'
  | 'upper_push' | 'upper_pull' | 'core' | 'full' | 'other';

export type Score7 = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Checkin = {
  id: string; date: ISODate;
  sleepQuality: Score7; stress: Score7; soreness: Score7; fatigue: Score7;
  sleepHours: number; note?: string; createdAt: string;
};

export type Session = {
  id: string; date: ISODate; type: SessionType;
  startedAt?: string; durationMin: number;
  rpe: number | null; rpeRecordedAt?: string;
  jumpBand?: 0 | 1 | 2 | 3; contactLevel?: 0 | 1 | 2; note?: string;
};

export type LiftSet = {
  id: string; sessionId: string; exerciseId: string;
  setIndex: number; weightKg: number; reps: number; rir?: number;
};

export type Exercise = {
  id: string; name: string; category: ExerciseCategory; isArchived: boolean;
};

export type JumpTest = {
  id: string; date: ISODate; type: 'cmj' | 'sj' | 'approach';
  heightCm: number; condition?: string;
};

export type Override = {
  id: string; date: ISODate; adviceKey: string; followed: boolean;
};

export type ReadinessWeights = {
  hooper: number; sleepHours: number; cmj: number;
  acwrDeviation: number; monotony: number;
};

export type Settings = {
  typeCoefficients: Record<SessionType, number>;
  readinessWeights: ReadinessWeights;
  notifyMorning?: string;
  seasonPhase?: string;
};

export type Store = {
  version: 1;
  exercises: Exercise[];
  checkins: Checkin[];
  sessions: Session[];
  liftSets: LiftSet[];
  jumpTests: JumpTest[];
  overrides: Override[];
  settings: Settings;
};

export const DEFAULT_SETTINGS: Settings = {
  typeCoefficients: {
    game: 1.2, basketball: 1.0, skill: 0.8,
    lift_heavy: 1.1, lift_volume: 1.0, conditioning: 0.9, recovery: 0.5,
  },
  readinessWeights: {
    hooper: -0.30, sleepHours: 0.20, cmj: 0.25,
    acwrDeviation: -0.15, monotony: -0.10,
  },
};
```

- [ ] **Step 3: テストを書いて落ちることを確認する**

`tests/types.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/core/types';

describe('DEFAULT_SETTINGS', () => {
  it('補正係数が仕様書の初期値と一致する', () => {
    expect(DEFAULT_SETTINGS.typeCoefficients).toEqual({
      game: 1.2, basketball: 1.0, skill: 0.8,
      lift_heavy: 1.1, lift_volume: 1.0, conditioning: 0.9, recovery: 0.5,
    });
  });

  it('レディネス重みの絶対値合計が 1.00 になる', () => {
    const w = DEFAULT_SETTINGS.readinessWeights;
    const sum = Math.abs(w.hooper) + Math.abs(w.sleepHours) + Math.abs(w.cmj)
      + Math.abs(w.acwrDeviation) + Math.abs(w.monotony);
    expect(sum).toBeCloseTo(1.0, 10);
  });
});
```

Run: `npm test`
Expected: PASS（型ファイルを先に書いたので通る。ツールチェーンが動くことの確認が目的）

- [ ] **Step 4: 型検査が通ることを確認する**

Run: `npx tsc --noEmit`
Expected: エラー 0 件

- [ ] **Step 5: コミット**

```bash
git add -A
git commit -m "chore: Vite + TypeScript + Vitest の雛形と型定義"
```

---

### Task 2: 日付ユーティリティ

日付は本アプリで最もバグを生みやすい箇所なので、独立したモジュールとして先にテストで固める。`Date` のタイムゾーン変換を通さず、文字列のまま扱う。

**Files:**
- Create: `src/core/dates.ts`
- Test: `tests/dates.test.ts`

**Interfaces:**
- Consumes: `ISODate`（Task 1）
- Produces: `addDays(d: ISODate, n: number): ISODate`, `diffDays(from: ISODate, to: ISODate): number`, `eachDay(from: ISODate, to: ISODate): ISODate[]`, `toISODate(d: Date): ISODate`, `weekdayJa(d: ISODate): string`

- [ ] **Step 1: 失敗するテストを書く**

`tests/dates.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { addDays, diffDays, eachDay, toISODate, weekdayJa } from '../src/core/dates';

describe('dates', () => {
  it('addDays は月をまたぐ', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('addDays は閏年を扱う', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('diffDays は暦日の差を返す', () => {
    expect(diffDays('2026-08-01', '2026-08-03')).toBe(2);
    expect(diffDays('2026-08-03', '2026-08-03')).toBe(0);
    expect(diffDays('2026-08-03', '2026-08-01')).toBe(-2);
  });

  it('eachDay は両端を含む連続した日付を返す', () => {
    expect(eachDay('2026-08-01', '2026-08-04'))
      .toEqual(['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04']);
    expect(eachDay('2026-08-03', '2026-08-03')).toEqual(['2026-08-03']);
  });

  it('toISODate はローカル日付を返す（UTC に寄せない）', () => {
    const d = new Date(2026, 7, 3, 23, 30); // ローカルの 8/3 23:30
    expect(toISODate(d)).toBe('2026-08-03');
  });

  it('weekdayJa は曜日を1文字で返す', () => {
    expect(weekdayJa('2026-08-03')).toBe('月');
    expect(weekdayJa('2026-08-09')).toBe('日');
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- dates`
Expected: FAIL（`Failed to resolve import "../src/core/dates"`）

- [ ] **Step 3: 実装する**

`src/core/dates.ts`:

```ts
import type { ISODate } from './types';

const MS_PER_DAY = 86_400_000;

/** ISODate を UTC 正午の Date に変換する。正午にすることで DST の前後でも日付が動かない。 */
function toUtcNoon(d: ISODate): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, day!, 12));
}

function fromUtc(dt: Date): ISODate {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromUtc(new Date(toUtcNoon(d).getTime() + n * MS_PER_DAY));
}

export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((toUtcNoon(to).getTime() - toUtcNoon(from).getTime()) / MS_PER_DAY);
}

export function eachDay(from: ISODate, to: ISODate): ISODate[] {
  const n = diffDays(from, to);
  if (n < 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

/** ローカルの年月日をそのまま文字列にする。UTC 変換を通さない。 */
export function toISODate(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function weekdayJa(d: ISODate): string {
  return WEEKDAYS[toUtcNoon(d).getUTCDay()]!;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- dates`
Expected: 6 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/dates.ts tests/dates.test.ts
git commit -m "feat: 日付ユーティリティ（タイムゾーン変換を通さない）"
```

---

### Task 3: 統計ユーティリティ

**Files:**
- Create: `src/core/stats.ts`
- Test: `tests/stats.test.ts`

**Interfaces:**
- Consumes: なし
- Produces: `mean(xs: number[]): number`, `sd(xs: number[]): number`, `median(xs: number[]): number`, `zscore(x: number, sample: number[]): number`

- [ ] **Step 1: 失敗するテストを書く**

`tests/stats.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { mean, sd, median, zscore } from '../src/core/stats';

describe('stats', () => {
  it('mean は算術平均を返す。空配列は 0', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(mean([])).toBe(0);
  });

  it('sd は母標準偏差（n で割る）を返す', () => {
    // [2,4,4,4,5,5,7,9] の母標準偏差は 2、標本標準偏差は約 2.138
    expect(sd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2, 10);
  });

  it('sd はすべて同値のとき 0 を返す', () => {
    expect(sd([5, 5, 5, 5])).toBe(0);
  });

  it('median は偶数個のとき中央2つの平均を返す', () => {
    expect(median([1, 3, 5, 7])).toBe(4);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([])).toBe(0);
  });

  it('zscore は標準偏差が 0 のとき 0 を返す（ゼロ除算回避）', () => {
    expect(zscore(5, [5, 5, 5])).toBe(0);
  });

  it('zscore は平均からの偏差を標準偏差で割る', () => {
    expect(zscore(7, [2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(1, 10);
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- stats`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/stats.ts`:

```ts
export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** 母標準偏差。Foster の Monotony 定義に合わせて n で割る。 */
export function sd(xs: number[]): number {
  if (xs.length === 0) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

/** 標本のばらつきが 0 のときは 0 を返す。毎日同じ値を入れても壊れないようにする。 */
export function zscore(x: number, sample: number[]): number {
  const s = sd(sample);
  if (s === 0) return 0;
  return (x - mean(sample)) / s;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- stats`
Expected: 6 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/stats.ts tests/stats.test.ts
git commit -m "feat: 統計ユーティリティ（母標準偏差、sd=0 で z は 0）"
```

---

### Task 4: セッション負荷と日次負荷

**Files:**
- Create: `src/core/load.ts`
- Test: `tests/load.test.ts`

**Interfaces:**
- Consumes: `Session`, `SessionType`, `Settings`（Task 1）、`eachDay`（Task 2）
- Produces: `sessionLoad(s: Session, k: Record<SessionType, number>): number`, `dailyLoadSeries(sessions: Session[], from: ISODate, to: ISODate, k: Record<SessionType, number>): { date: ISODate; load: number }[]`

- [ ] **Step 1: 失敗するテストを書く**

`tests/load.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { sessionLoad, dailyLoadSeries } from '../src/core/load';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Session } from '../src/core/types';

const k = DEFAULT_SETTINGS.typeCoefficients;

function s(over: Partial<Session>): Session {
  return {
    id: 'x', date: '2026-08-01', type: 'basketball',
    durationMin: 90, rpe: 6, ...over,
  };
}

describe('sessionLoad', () => {
  it('k × RPE × 分 を返す', () => {
    expect(sessionLoad(s({ type: 'basketball', rpe: 6, durationMin: 90 }), k)).toBe(540);
    expect(sessionLoad(s({ type: 'game', rpe: 8, durationMin: 40 }), k)).toBeCloseTo(384, 10);
    expect(sessionLoad(s({ type: 'recovery', rpe: 2, durationMin: 30 }), k)).toBe(30);
  });

  it('RPE が null のセッションは 0 を返す', () => {
    expect(sessionLoad(s({ rpe: null, durationMin: 120 }), k)).toBe(0);
  });
});

describe('dailyLoadSeries', () => {
  it('同じ日の複数セッションを合算する', () => {
    const out = dailyLoadSeries(
      [s({ date: '2026-08-01', type: 'basketball', rpe: 6, durationMin: 90 }),
       s({ date: '2026-08-01', type: 'lift_heavy', rpe: 7, durationMin: 60 })],
      '2026-08-01', '2026-08-01', k,
    );
    expect(out).toEqual([{ date: '2026-08-01', load: 540 + 462 }]);
  });

  it('セッションのない日も負荷 0 の日として含める', () => {
    const out = dailyLoadSeries(
      [s({ date: '2026-08-03', rpe: 6, durationMin: 90 })],
      '2026-08-01', '2026-08-04', k,
    );
    expect(out.map((d) => d.date)).toEqual(
      ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04'],
    );
    expect(out.map((d) => d.load)).toEqual([0, 0, 540, 0]);
  });

  it('範囲外のセッションは無視する', () => {
    const out = dailyLoadSeries(
      [s({ date: '2026-07-20', rpe: 10, durationMin: 100 })],
      '2026-08-01', '2026-08-02', k,
    );
    expect(out.map((d) => d.load)).toEqual([0, 0]);
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- load`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/load.ts`:

```ts
import type { ISODate, Session, SessionType } from './types';
import { eachDay } from './dates';

/**
 * 補正セッション負荷 = k × RPE × 時間(分)。
 * RPE 未入力のセッションは時間が入っていても負荷を算出できないため 0 とする。
 */
export function sessionLoad(s: Session, k: Record<SessionType, number>): number {
  if (s.rpe === null) return 0;
  return k[s.type] * s.rpe * s.durationMin;
}

/**
 * 期間内の全日について日次負荷を返す。
 * セッションのない日を欠測にすると EWMA と Monotony が壊れるため、必ず 0 の日として含める。
 */
export function dailyLoadSeries(
  sessions: Session[],
  from: ISODate,
  to: ISODate,
  k: Record<SessionType, number>,
): { date: ISODate; load: number }[] {
  const byDate = new Map<ISODate, number>();
  for (const s of sessions) {
    byDate.set(s.date, (byDate.get(s.date) ?? 0) + sessionLoad(s, k));
  }
  return eachDay(from, to).map((date) => ({ date, load: byDate.get(date) ?? 0 }));
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- load`
Expected: 5 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/load.ts tests/load.test.ts
git commit -m "feat: セッション負荷と日次負荷（休養日を 0 として含める）"
```

---

### Task 5: EWMA と ACWR

**Files:**
- Create: `src/core/ewma.ts`
- Test: `tests/ewma.test.ts`

**Interfaces:**
- Consumes: なし
- Produces: `LAMBDA_ACUTE`, `LAMBDA_CHRONIC`, `ewmaSeries(loads: number[], lambda: number): number[]`, `acwrBand(acwr: number): AcwrBand`, `type AcwrBand = { key: 'low'|'ok'|'rising'|'high'; label: string; color: 'blue'|'green'|'yellow'|'red' }`

- [ ] **Step 1: 失敗するテストを書く**

`tests/ewma.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { ewmaSeries, acwrBand, LAMBDA_ACUTE, LAMBDA_CHRONIC } from '../src/core/ewma';

describe('ewmaSeries', () => {
  it('初期値 0 から始めて逐次更新する', () => {
    const out = ewmaSeries([100, 0, 200], LAMBDA_ACUTE);
    expect(out[0]).toBeCloseTo(25, 10);        // 100*0.25 + 0*0.75
    expect(out[1]).toBeCloseTo(18.75, 10);     // 0*0.25 + 25*0.75
    expect(out[2]).toBeCloseTo(64.0625, 10);   // 200*0.25 + 18.75*0.75
  });

  it('慢性は急性よりゆっくり立ち上がる', () => {
    const a = ewmaSeries([100, 100, 100], LAMBDA_ACUTE);
    const c = ewmaSeries([100, 100, 100], LAMBDA_CHRONIC);
    expect(a[2]!).toBeGreaterThan(c[2]!);
  });

  it('空配列は空配列を返す', () => {
    expect(ewmaSeries([], LAMBDA_ACUTE)).toEqual([]);
  });

  it('λ の定数値が仕様通り', () => {
    expect(LAMBDA_ACUTE).toBe(0.25);
    expect(LAMBDA_CHRONIC).toBe(0.069);
  });
});

describe('acwrBand', () => {
  it('境界値を仕様通りに分類する', () => {
    expect(acwrBand(0.79).key).toBe('low');
    expect(acwrBand(0.8).key).toBe('ok');      // 0.8 は適正に含む
    expect(acwrBand(1.3).key).toBe('ok');      // 1.3 は適正に含む
    expect(acwrBand(1.31).key).toBe('rising');
    expect(acwrBand(1.5).key).toBe('rising');  // 1.5 は「増加が速い」に含む
    expect(acwrBand(1.51).key).toBe('high');
  });

  it('色だけでなくテキストラベルを持つ', () => {
    expect(acwrBand(1.0)).toEqual({ key: 'ok', label: '適正', color: 'green' });
    expect(acwrBand(2.0)).toEqual({ key: 'high', label: '過負荷リスク', color: 'red' });
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- ewma`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/ewma.ts`:

```ts
export const LAMBDA_ACUTE = 0.25;    // 2 / (7 + 1)
export const LAMBDA_CHRONIC = 0.069; // 2 / (28 + 1) を小数第3位で丸めた値

/** 各日の EWMA を返す。前日値 0 から開始する。 */
export function ewmaSeries(loads: number[], lambda: number): number[] {
  let prev = 0;
  return loads.map((load) => {
    prev = load * lambda + prev * (1 - lambda);
    return prev;
  });
}

export type AcwrBand = {
  key: 'low' | 'ok' | 'rising' | 'high';
  label: string;
  color: 'blue' | 'green' | 'yellow' | 'red';
};

export function acwrBand(acwr: number): AcwrBand {
  if (acwr < 0.8) return { key: 'low', label: '負荷不足', color: 'blue' };
  if (acwr <= 1.3) return { key: 'ok', label: '適正', color: 'green' };
  if (acwr <= 1.5) return { key: 'rising', label: '増加が速い', color: 'yellow' };
  return { key: 'high', label: '過負荷リスク', color: 'red' };
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- ewma`
Expected: 6 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/ewma.ts tests/ewma.test.ts
git commit -m "feat: EWMA と ACWR 判定帯（境界値を仕様通りに固定）"
```

---

### Task 6: Monotony と Strain

**Files:**
- Create: `src/core/monotony.ts`
- Test: `tests/monotony.test.ts`

**Interfaces:**
- Consumes: `mean`, `sd`（Task 3）
- Produces: `monotony(last7: number[]): number | null`, `strain(last7: number[]): number | null`

- [ ] **Step 1: 失敗するテストを書く**

`tests/monotony.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { monotony, strain } from '../src/core/monotony';

describe('monotony', () => {
  it('平均 / 母標準偏差 を返す', () => {
    // [200,0,200,0,200,0,200] → mean 800/7、母sd は mean/sqrt(4/3) の関係になる
    const m = monotony([200, 0, 200, 0, 200, 0, 200]);
    expect(m).toBeCloseTo(1.1547, 4);
  });

  it('7日すべて同値なら null（標準偏差 0）', () => {
    expect(monotony([300, 300, 300, 300, 300, 300, 300])).toBeNull();
  });

  it('全休の週も null', () => {
    expect(monotony([0, 0, 0, 0, 0, 0, 0])).toBeNull();
  });

  it('7日に満たなければ null', () => {
    expect(monotony([100, 200, 300])).toBeNull();
  });

  it('休養日を挟むと単調性が下がる', () => {
    const flat = monotony([300, 300, 300, 300, 300, 300, 299])!;
    const withRest = monotony([400, 400, 400, 0, 400, 400, 400])!;
    expect(withRest).toBeLessThan(flat);
  });
});

describe('strain', () => {
  it('週総負荷 × Monotony を返す', () => {
    const loads = [200, 0, 200, 0, 200, 0, 200];
    expect(strain(loads)).toBeCloseTo(800 * 1.1547, 2);
  });

  it('Monotony が null なら null', () => {
    expect(strain([300, 300, 300, 300, 300, 300, 300])).toBeNull();
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- monotony`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/monotony.ts`:

```ts
import { mean, sd } from './stats';

/**
 * Foster の Monotony。直近7日の平均 / 母標準偏差。
 * 毎日同じくらいの負荷をかけ続けている状態を検出する。
 */
export function monotony(last7: number[]): number | null {
  if (last7.length !== 7) return null;
  const s = sd(last7);
  if (s === 0) return null;
  return mean(last7) / s;
}

export function strain(last7: number[]): number | null {
  const m = monotony(last7);
  if (m === null) return null;
  return last7.reduce((a, b) => a + b, 0) * m;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- monotony`
Expected: 7 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/monotony.ts tests/monotony.test.ts
git commit -m "feat: Monotony と Strain"
```

---

### Task 7: ウエイト指標（VL・推定1RM・部位別集計）

**Files:**
- Create: `src/core/volume.ts`
- Test: `tests/volume.test.ts`

**Interfaces:**
- Consumes: `LiftSet`, `Exercise`, `ExerciseCategory`（Task 1）
- Produces: `volumeLoad(set: LiftSet): number`, `estimated1RM(weightKg: number, reps: number): number`, `volumeByCategory(sets: LiftSet[], exercises: Exercise[]): Record<ExerciseCategory, number>`, `lowerBodyVolume(byCat: Record<ExerciseCategory, number>): number`

- [ ] **Step 1: 失敗するテストを書く**

`tests/volume.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { volumeLoad, estimated1RM, volumeByCategory, lowerBodyVolume } from '../src/core/volume';
import type { Exercise, LiftSet } from '../src/core/types';
import { newId } from '../src/core/id';

const exercises: Exercise[] = [
  { id: 'sq', name: 'バックスクワット', category: 'quad', isArchived: false },
  { id: 'rdl', name: 'ルーマニアンデッドリフト', category: 'hamstring', isArchived: false },
  { id: 'bp', name: 'ベンチプレス', category: 'upper_push', isArchived: false },
  { id: 'pc', name: 'パワークリーン', category: 'full', isArchived: false },
];

function set(exerciseId: string, weightKg: number, reps: number): LiftSet {
  return { id: newId(), sessionId: 's1', exerciseId, setIndex: 0, weightKg, reps };
}

describe('volumeLoad', () => {
  it('重量 × レップ を返す', () => {
    expect(volumeLoad(set('sq', 100, 5))).toBe(500);
  });
});

describe('estimated1RM', () => {
  it('Epley 式で計算する', () => {
    expect(estimated1RM(100, 5)).toBeCloseTo(116.6667, 4);
    expect(estimated1RM(100, 1)).toBeCloseTo(103.3333, 4);
  });
});

describe('volumeByCategory', () => {
  it('部位ごとに VL を合算する', () => {
    const out = volumeByCategory(
      [set('sq', 100, 5), set('sq', 100, 5), set('bp', 60, 8)],
      exercises,
    );
    expect(out.quad).toBe(1000);
    expect(out.upper_push).toBe(480);
    expect(out.calf).toBe(0);
  });

  it('未登録の種目は other に入れる', () => {
    const out = volumeByCategory([set('unknown', 50, 10)], exercises);
    expect(out.other).toBe(500);
  });
});

describe('lowerBodyVolume', () => {
  it('下肢4部位に全身の半分を足す', () => {
    const out = volumeByCategory(
      [set('sq', 100, 5), set('rdl', 80, 5), set('pc', 60, 3)],
      exercises,
    );
    // quad 500 + hamstring 400 + glute 0 + calf 0 + full 180 * 0.5 = 990
    expect(lowerBodyVolume(out)).toBe(990);
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- volume`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/volume.ts`:

```ts
import type { Exercise, ExerciseCategory, LiftSet } from './types';

export const CATEGORIES: ExerciseCategory[] = [
  'quad', 'hamstring', 'glute', 'calf',
  'upper_push', 'upper_pull', 'core', 'full', 'other',
];

export function volumeLoad(set: LiftSet): number {
  return set.weightKg * set.reps;
}

/** Epley 式。 */
export function estimated1RM(weightKg: number, reps: number): number {
  return weightKg * (1 + reps / 30);
}

export function volumeByCategory(
  sets: LiftSet[],
  exercises: Exercise[],
): Record<ExerciseCategory, number> {
  const catOf = new Map(exercises.map((e) => [e.id, e.category]));
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<ExerciseCategory, number>;
  for (const s of sets) {
    const cat = catOf.get(s.exerciseId) ?? 'other';
    out[cat] += volumeLoad(s);
  }
  return out;
}

/** 下肢のボリューム。全身種目は下肢への寄与を半分として数える。 */
export function lowerBodyVolume(byCat: Record<ExerciseCategory, number>): number {
  return byCat.quad + byCat.hamstring + byCat.glute + byCat.calf + byCat.full * 0.5;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- volume`
Expected: 5 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/volume.ts tests/volume.test.ts
git commit -m "feat: VL・推定1RM・部位別集計・下肢ボリューム"
```

---

### Task 8: レディネススコア

欠損した指標の重みを残りに配分する処理がこのタスクの核心。符号を保ったまま、重みの絶対値合計が常に 1.00 になるようにする。

**Files:**
- Create: `src/core/readiness.ts`
- Test: `tests/readiness.test.ts`

**Interfaces:**
- Consumes: `ReadinessWeights`, `DEFAULT_SETTINGS`（Task 1）
- Produces: `type ReadinessInputs = { hooper: number|null; sleepHours: number|null; cmj: number|null; acwrDeviation: number|null; monotony: number|null }`（各値は Zスコア）、`reallocateWeights(w: ReadinessWeights, z: ReadinessInputs): ReadinessWeights | null`, `readinessScore(z: ReadinessInputs, w: ReadinessWeights): number | null`, `readinessStatus(r: number): ReadinessStatus`, `type ReadinessStatus = { key: 'green'|'yellow'|'orange'|'red'; label: string; color: 'green'|'yellow'|'orange'|'red' }`

- [ ] **Step 1: 失敗するテストを書く**

`tests/readiness.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { reallocateWeights, readinessScore, readinessStatus } from '../src/core/readiness';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { ReadinessInputs } from '../src/core/readiness';

const W = DEFAULT_SETTINGS.readinessWeights;

function absSum(w: { [k: string]: number }): number {
  return Object.values(w).reduce((a, b) => a + Math.abs(b), 0);
}

const allPresent: ReadinessInputs = {
  hooper: 0, sleepHours: 0, cmj: 0, acwrDeviation: 0, monotony: 0,
};

describe('reallocateWeights', () => {
  it('欠損がなければ元の重みをそのまま返す', () => {
    expect(reallocateWeights(W, allPresent)).toEqual(W);
  });

  it('CMJ 欠損時、0.25 を残り4項目に絶対値の比で配分する', () => {
    const out = reallocateWeights(W, { ...allPresent, cmj: null })!;
    expect(out.cmj).toBe(0);
    expect(out.hooper).toBeCloseTo(-0.40, 10);       // -(0.30 + 0.30*0.25/0.75)
    expect(out.sleepHours).toBeCloseTo(0.2666667, 6);
    expect(out.acwrDeviation).toBeCloseTo(-0.20, 10);
    expect(out.monotony).toBeCloseTo(-0.1333333, 6);
  });

  it('再配分後も絶対値合計が 1.00 になる', () => {
    for (const missing of ['cmj', 'monotony', 'acwrDeviation'] as const) {
      const out = reallocateWeights(W, { ...allPresent, [missing]: null })!;
      expect(absSum(out)).toBeCloseTo(1.0, 10);
    }
  });

  it('複数欠損でも絶対値合計が 1.00 で符号が保たれる', () => {
    const out = reallocateWeights(W, { ...allPresent, cmj: null, monotony: null })!;
    expect(absSum(out)).toBeCloseTo(1.0, 10);
    expect(out.hooper).toBeLessThan(0);
    expect(out.sleepHours).toBeGreaterThan(0);
  });

  it('全項目欠損なら null', () => {
    expect(reallocateWeights(W, {
      hooper: null, sleepHours: null, cmj: null, acwrDeviation: null, monotony: null,
    })).toBeNull();
  });
});

describe('readinessScore', () => {
  it('すべて平均どおり（z=0）なら 50', () => {
    expect(readinessScore(allPresent, W)).toBeCloseTo(50, 10);
  });

  it('Hooper が高い（=調子が悪い）ほどスコアが下がる', () => {
    const bad = readinessScore({ ...allPresent, hooper: 2 }, W)!;
    expect(bad).toBeCloseTo(50 + 10 * (-0.30 * 2), 10); // 44
    expect(bad).toBeLessThan(50);
  });

  it('0〜100 にクランプする', () => {
    expect(readinessScore({ ...allPresent, hooper: -100 }, W)).toBe(100);
    expect(readinessScore({ ...allPresent, hooper: 100 }, W)).toBe(0);
  });

  it('全項目欠損なら null', () => {
    expect(readinessScore({
      hooper: null, sleepHours: null, cmj: null, acwrDeviation: null, monotony: null,
    }, W)).toBeNull();
  });
});

describe('readinessStatus', () => {
  it('境界値を仕様通りに分類する', () => {
    expect(readinessStatus(70).key).toBe('green');
    expect(readinessStatus(69).key).toBe('yellow');
    expect(readinessStatus(50).key).toBe('yellow');
    expect(readinessStatus(49).key).toBe('orange');
    expect(readinessStatus(35).key).toBe('orange');
    expect(readinessStatus(34).key).toBe('red');
  });

  it('色だけでなくテキストラベルを持つ', () => {
    expect(readinessStatus(80).label).toBe('Green');
    expect(readinessStatus(10).label).toBe('Red');
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- readiness`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/readiness.ts`:

```ts
import type { ReadinessWeights } from './types';

/** 各値は「直近30日に対する Zスコア」。測定がない項目は null。 */
export type ReadinessInputs = {
  hooper: number | null;
  sleepHours: number | null;
  cmj: number | null;
  acwrDeviation: number | null;
  monotony: number | null;
};

const KEYS = ['hooper', 'sleepHours', 'cmj', 'acwrDeviation', 'monotony'] as const;

/**
 * 欠損した項目の重みを、残る項目に「重みの絶対値の比」で配分する。
 * 符号は元の重みのものを保ち、再配分後の絶対値合計は **入力の合計に関わらず**
 * 常に 1.00 になる（設定画面でユーザーが重みを自由に編集できるため、
 * 入力が 1.00 に揃っていることを前提にしてはならない）。
 */
export function reallocateWeights(
  w: ReadinessWeights,
  z: ReadinessInputs,
): ReadinessWeights | null {
  const present = KEYS.filter((k) => z[k] !== null);
  if (present.length === 0) return null;

  const presentAbs = present.reduce((a, k) => a + Math.abs(w[k]), 0);
  if (presentAbs === 0) return null;

  const out = {} as ReadinessWeights;
  for (const k of KEYS) {
    // 残る項目の絶対値で割ることで、合計は常に 1.00 に正規化される。
    // 入力が既に合計 1.00 のときは、欠損分を比例配分した結果と一致する。
    out[k] = z[k] === null ? 0 : (Math.sign(w[k]) * Math.abs(w[k])) / presentAbs;
  }
  return out;
}

export function readinessScore(z: ReadinessInputs, w: ReadinessWeights): number | null {
  const weights = reallocateWeights(w, z);
  if (weights === null) return null;

  let raw = 0;
  for (const k of KEYS) {
    const v = z[k];
    if (v !== null) raw += weights[k] * v;
  }
  return Math.min(100, Math.max(0, 50 + 10 * raw));
}

export type ReadinessStatus = {
  key: 'green' | 'yellow' | 'orange' | 'red';
  label: string;
  color: 'green' | 'yellow' | 'orange' | 'red';
};

export function readinessStatus(r: number): ReadinessStatus {
  if (r >= 70) return { key: 'green', label: 'Green', color: 'green' };
  if (r >= 50) return { key: 'yellow', label: 'Yellow', color: 'yellow' };
  if (r >= 35) return { key: 'orange', label: 'Orange', color: 'orange' };
  return { key: 'red', label: 'Red', color: 'red' };
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- readiness`
Expected: 11 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/readiness.ts tests/readiness.test.ts
git commit -m "feat: レディネススコア（欠損時は絶対値の比で重みを再配分）"
```

---

### Task 9: 推奨文の生成

「予定通り実施可」は**他のどの規則にも当たらなかったときだけ**出す。単純に上から2件取ると「ボリュームを削減」と「予定通り実施可」が並んで矛盾するため、フォールバックは別扱いにする。

**Files:**
- Create: `src/core/advice.ts`
- Test: `tests/advice.test.ts`

**Interfaces:**
- Consumes: なし
- Produces: `type Advice = { key: string; message: string; severity: 'high'|'mid'|'low' }`, `type AdviceInput = { cmjDeviationPct: number|null; readiness: number|null; acwr: number|null; monotony: number|null; soreness: number|null; lowerVl7d: number|null; lowerVlBaseline: number|null }`, `generateAdvice(input: AdviceInput): Advice[]`

- [ ] **Step 1: 失敗するテストを書く**

`tests/advice.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { generateAdvice } from '../src/core/advice';
import type { AdviceInput } from '../src/core/advice';

const none: AdviceInput = {
  cmjDeviationPct: null, readiness: null, acwr: null,
  monotony: null, soreness: null, lowerVl7d: null, lowerVlBaseline: null,
};

describe('generateAdvice', () => {
  it('何も該当しなければ「予定通り」1件だけ返す', () => {
    const out = generateAdvice({ ...none, readiness: 80, acwr: 1.0, monotony: 1.2, soreness: 2 });
    expect(out).toHaveLength(1);
    expect(out[0]!.key).toBe('as_planned');
    expect(out[0]!.severity).toBe('low');
  });

  it('該当があるとき「予定通り」は出さない', () => {
    const out = generateAdvice({ ...none, readiness: 45, acwr: 1.0 });
    expect(out.map((a) => a.key)).not.toContain('as_planned');
  });

  it('最大2件までしか返さない', () => {
    const out = generateAdvice({
      ...none, cmjDeviationPct: -12, readiness: 30, acwr: 1.8, monotony: 2.5, soreness: 7,
    });
    expect(out).toHaveLength(2);
  });

  it('優先度順に返す', () => {
    const out = generateAdvice({
      ...none, cmjDeviationPct: -12, readiness: 30, acwr: 1.8,
    });
    expect(out.map((a) => a.key)).toEqual(['cmj_drop', 'readiness_very_low']);
  });

  it('CMJ が -10% 以下で神経筋疲労の警告を出す', () => {
    expect(generateAdvice({ ...none, cmjDeviationPct: -10 })[0]!.key).toBe('cmj_drop');
    expect(generateAdvice({ ...none, cmjDeviationPct: -9.9 })[0]!.key).toBe('as_planned');
  });

  it('ACWR 1.5 超で負荷増加の警告を出す', () => {
    expect(generateAdvice({ ...none, acwr: 1.51 })[0]!.key).toBe('acwr_high');
    expect(generateAdvice({ ...none, acwr: 1.5 })[0]!.key).toBe('as_planned');
  });

  it('Monotony 2.0 超で休養日の提案を出す', () => {
    expect(generateAdvice({ ...none, monotony: 2.01 })[0]!.key).toBe('monotony_high');
  });

  it('筋肉痛 6 以上で下肢ボリュームの削減を提案する', () => {
    expect(generateAdvice({ ...none, soreness: 6 })[0]!.key).toBe('soreness_high');
  });

  it('下肢VLが基準比 +30% 超で注意を出す', () => {
    const over = generateAdvice({ ...none, lowerVl7d: 1310, lowerVlBaseline: 1000 });
    expect(over[0]!.key).toBe('lower_vl_high');
    const under = generateAdvice({ ...none, lowerVl7d: 1300, lowerVlBaseline: 1000 });
    expect(under[0]!.key).toBe('as_planned');
  });

  it('null の指標は判定をスキップする', () => {
    const out = generateAdvice(none);
    expect(out[0]!.key).toBe('as_planned');
  });

  it('すべての文面が断定的な傷害予測を含まない', () => {
    const out = generateAdvice({ ...none, acwr: 2.0 });
    expect(out[0]!.message).not.toMatch(/怪我|傷害|故障/);
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- advice`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/advice.ts`:

```ts
export type Advice = {
  key: string;
  message: string;
  severity: 'high' | 'mid' | 'low';
};

export type AdviceInput = {
  cmjDeviationPct: number | null;  // ベースライン比の変化率(%)。-10 は 10% 低下
  readiness: number | null;
  acwr: number | null;
  monotony: number | null;
  soreness: number | null;         // Hooper の筋肉痛 1-7
  lowerVl7d: number | null;
  lowerVlBaseline: number | null;
};

/** 優先度順。条件に合う最初の2件を返す。 */
const RULES: { key: string; severity: Advice['severity']; test: (i: AdviceInput) => boolean; message: string }[] = [
  {
    key: 'cmj_drop', severity: 'high',
    test: (i) => i.cmjDeviationPct !== null && i.cmjDeviationPct <= -10,
    message: '神経筋疲労のサインが出ています。高強度は避け、48時間の回復を優先してください。',
  },
  {
    key: 'readiness_very_low', severity: 'high',
    test: (i) => i.readiness !== null && i.readiness < 35,
    message: '完全休養、またはアクティブリカバリーを推奨します。',
  },
  {
    key: 'acwr_high', severity: 'high',
    test: (i) => i.acwr !== null && i.acwr > 1.5,
    message: '直近の負荷増加が急です。今週の総負荷を先週比10%以内に抑えてください。',
  },
  {
    key: 'monotony_high', severity: 'mid',
    test: (i) => i.monotony !== null && i.monotony > 2.0,
    message: '負荷が単調です。完全休養日を1日確保してください。',
  },
  {
    key: 'soreness_high', severity: 'mid',
    test: (i) => i.soreness !== null && i.soreness >= 6,
    message: '筋肉痛が強く出ています。下肢のボリュームを50%に落とし、ジャンプ系は中止してください。',
  },
  {
    key: 'lower_vl_high', severity: 'mid',
    test: (i) => i.lowerVl7d !== null && i.lowerVlBaseline !== null
      && i.lowerVlBaseline > 0 && i.lowerVl7d > i.lowerVlBaseline * 1.3,
    message: '下肢の週間ボリュームが高水準です。ジャンプ能力の低下に注意してください。',
  },
  {
    // 帯にする。readiness < 50 だけだと readiness_very_low と同時に該当し、
    // 「完全休養」と「強度は維持」が並んで矛盾する。
    key: 'readiness_low', severity: 'mid',
    test: (i) => i.readiness !== null && i.readiness >= 35 && i.readiness < 50,
    message: '強度は維持しつつ、ボリュームを20〜30%削減してください。',
  },
];

const AS_PLANNED: Advice = {
  key: 'as_planned', severity: 'low', message: '予定通り実施可。',
};

export function generateAdvice(input: AdviceInput): Advice[] {
  const hits = RULES
    .filter((r) => r.test(input))
    .map((r) => ({ key: r.key, message: r.message, severity: r.severity }));

  // 「予定通り」は他に何も該当しないときだけ出す。並べると矛盾するため。
  if (hits.length === 0) return [AS_PLANNED];
  return hits.slice(0, 2);
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- advice`
Expected: 11 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/core/advice.ts tests/advice.test.ts
git commit -m "feat: 推奨文の生成（フォールバックは他に該当がないときだけ）"
```

---

### Task 10: 日次メトリクスの統合計算

ここまでの純関数を日付順に回す司令塔。保存はせず、呼ばれるたびに全期間を計算し直す。

**Files:**
- Create: `src/core/metrics.ts`
- Test: `tests/metrics.test.ts`

**Interfaces:**
- Consumes: Task 2〜9 のすべて
- Produces: `type DayMetric = { date: ISODate; load: number; acute: number; chronic: number; acwr: number|null; monotony: number|null; strain: number|null; hooperIndex: number|null; readiness: number|null; lowerVl7d: number; advice: Advice[] }`, `computeMetrics(store: Store, today: ISODate): DayMetric[]`, `hooperIndex(c: Checkin): number`, `cmjDeviationPct(jumpTests: JumpTest[], date: ISODate): number|null`

- [ ] **Step 1: 失敗するテストを書く**

`tests/metrics.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { computeMetrics, hooperIndex, cmjDeviationPct } from '../src/core/metrics';
import { DEFAULT_SETTINGS } from '../src/core/types';
import type { Checkin, JumpTest, Session, Store } from '../src/core/types';
import { addDays } from '../src/core/dates';
import { newId } from '../src/core/id';

function emptyStore(): Store {
  return {
    version: 1, exercises: [], checkins: [], sessions: [],
    liftSets: [], jumpTests: [], overrides: [], settings: DEFAULT_SETTINGS,
  };
}

function session(date: string, rpe: number, min: number): Session {
  return { id: newId(), date, type: 'basketball', durationMin: min, rpe };
}

function checkin(date: string, v: 1|2|3|4|5|6|7, hours = 7): Checkin {
  return {
    id: newId(), date,
    sleepQuality: v, stress: v, soreness: v, fatigue: v,
    sleepHours: hours, createdAt: `${date}T07:00:00`,
  };
}

describe('hooperIndex', () => {
  it('4項目の合計を返す', () => {
    expect(hooperIndex(checkin('2026-08-01', 3))).toBe(12);
  });
});

describe('computeMetrics', () => {
  it('記録がなければ空配列を返す', () => {
    expect(computeMetrics(emptyStore(), '2026-08-03')).toEqual([]);
  });

  it('最古の記録日から今日までの全日を返す（休養日を含む）', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    const out = computeMetrics(st, '2026-08-04');
    expect(out.map((d) => d.date)).toEqual(
      ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04'],
    );
    expect(out.map((d) => d.load)).toEqual([540, 0, 0, 0]);
  });

  it('28日未満は ACWR が null', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    const out = computeMetrics(st, addDays('2026-08-01', 26)); // 経過27日目
    expect(out.at(-1)!.acwr).toBeNull();
  });

  it('28日以上経つと ACWR が算出される', () => {
    const st = emptyStore();
    // 28日分、隔日で練習する
    st.sessions = Array.from({ length: 28 }, (_, i) =>
      i % 2 === 0 ? session(addDays('2026-07-01', i), 6, 90) : null,
    ).filter((s): s is Session => s !== null);
    const out = computeMetrics(st, addDays('2026-07-01', 27));
    const last = out.at(-1)!;
    expect(last.acwr).not.toBeNull();
    expect(last.acwr!).toBeGreaterThan(0);
    expect(last.acwr!).toBeCloseTo(last.acute / last.chronic, 10);
  });

  it('ACWR が null の日はレディネスも null', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    st.checkins = [checkin('2026-08-01', 3)];
    const out = computeMetrics(st, '2026-08-02');
    expect(out.at(-1)!.readiness).toBeNull();
  });

  it('係数を変えると過去分も再計算される', () => {
    const st = emptyStore();
    st.sessions = [session('2026-08-01', 6, 90)];
    const before = computeMetrics(st, '2026-08-01')[0]!.load;
    st.settings = {
      ...DEFAULT_SETTINGS,
      typeCoefficients: { ...DEFAULT_SETTINGS.typeCoefficients, basketball: 2.0 },
    };
    const after = computeMetrics(st, '2026-08-01')[0]!.load;
    expect(before).toBe(540);
    expect(after).toBe(1080);
  });
});

describe('cmjDeviationPct', () => {
  const jt = (date: string, cm: number): JumpTest =>
    ({ id: newId(), date, type: 'cmj', heightCm: cm });

  it('直近30日の中央値からの変化率を返す', () => {
    const tests = [jt('2026-07-10', 60), jt('2026-07-20', 60), jt('2026-07-30', 54)];
    expect(cmjDeviationPct(tests, '2026-07-30')).toBeCloseTo(-10, 10);
  });

  it('測定値を持ち越すが、14日を超えたら null に戻す', () => {
    const tests = [jt('2026-07-01', 60), jt('2026-07-10', 60), jt('2026-07-20', 54)];
    expect(cmjDeviationPct(tests, '2026-08-01')).toBeCloseTo(-10, 10); // 12日後は持ち越す
    expect(cmjDeviationPct(tests, '2026-08-05')).toBeNull();           // 16日後は無効
  });

  it('測定がなければ null', () => {
    expect(cmjDeviationPct([], '2026-08-01')).toBeNull();
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- metrics`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/core/metrics.ts`:

```ts
import type { Checkin, ISODate, JumpTest, Store } from './types';
import { addDays, diffDays, eachDay } from './dates';
import { dailyLoadSeries } from './load';
import { LAMBDA_ACUTE, LAMBDA_CHRONIC } from './ewma';
import { monotony, strain } from './monotony';
import { median, zscore } from './stats';
import { readinessScore } from './readiness';
import type { ReadinessInputs } from './readiness';
import { generateAdvice } from './advice';
import type { Advice } from './advice';
import { lowerBodyVolume, volumeByCategory } from './volume';

export type DayMetric = {
  date: ISODate;
  load: number;
  acute: number;
  chronic: number;
  acwr: number | null;
  monotony: number | null;
  strain: number | null;
  hooperIndex: number | null;
  readiness: number | null;
  lowerVl7d: number;
  advice: Advice[];
};

export function hooperIndex(c: Checkin): number {
  return c.sleepQuality + c.stress + c.soreness + c.fatigue;
}

const CMJ_CARRY_DAYS = 14;

/** 直近の CMJ 測定値が、直近30日の中央値から何%外れているか。 */
export function cmjDeviationPct(jumpTests: JumpTest[], date: ISODate): number | null {
  const cmj = jumpTests
    .filter((j) => j.type === 'cmj' && diffDays(j.date, date) >= 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = cmj.at(-1);
  if (!latest) return null;
  if (diffDays(latest.date, date) > CMJ_CARRY_DAYS) return null;

  // 評価対象である最新測定値自身はベースラインに含めない。自分と比べても偏差は出ない。
  const window = cmj.filter((j) => j !== latest && diffDays(j.date, date) < 30);
  const base = median(window.map((j) => j.heightCm));
  if (base === 0) return null;
  return (latest.heightCm / base - 1) * 100;
}

const MIN_DAYS_FOR_ACWR = 28;
const Z_WINDOW = 30;
const MIN_SAMPLES_FOR_Z = 10;

/** 直近 Z_WINDOW 日の値を集める。サンプルが足りなければ null を返す。 */
function zOf(
  history: { date: ISODate; value: number | null }[],
  date: ISODate,
  current: number | null,
): number | null {
  if (current === null) return null;
  const window = history
    .filter((h) => h.value !== null && diffDays(h.date, date) >= 0 && diffDays(h.date, date) < Z_WINDOW)
    .map((h) => h.value!);
  if (window.length < MIN_SAMPLES_FOR_Z) return null;
  return zscore(current, window);
}

export function computeMetrics(store: Store, today: ISODate): DayMetric[] {
  const dates = [
    ...store.sessions.map((s) => s.date),
    ...store.checkins.map((c) => c.date),
    ...store.jumpTests.map((j) => j.date),
  ].sort();
  const first = dates[0];
  if (!first) return [];

  const days = eachDay(first, today);
  const loads = dailyLoadSeries(store.sessions, first, today, store.settings.typeCoefficients);
  const loadByDate = new Map(loads.map((l) => [l.date, l.load]));

  const checkinByDate = new Map(store.checkins.map((c) => [c.date, c]));
  const setsBySession = new Map<string, typeof store.liftSets>();
  for (const set of store.liftSets) {
    const arr = setsBySession.get(set.sessionId) ?? [];
    arr.push(set);
    setsBySession.set(set.sessionId, arr);
  }
  const lowerVlByDate = new Map<ISODate, number>();
  for (const s of store.sessions) {
    const sets = setsBySession.get(s.id) ?? [];
    if (sets.length === 0) continue;
    const vl = lowerBodyVolume(volumeByCategory(sets, store.exercises));
    lowerVlByDate.set(s.date, (lowerVlByDate.get(s.date) ?? 0) + vl);
  }

  // 履歴を溜めながら1日ずつ進む。Zスコアは「その日までの直近30日」で計算する。
  const hooperHist: { date: ISODate; value: number | null }[] = [];
  const sleepHist: { date: ISODate; value: number | null }[] = [];
  const cmjHist: { date: ISODate; value: number | null }[] = [];
  const acwrDevHist: { date: ISODate; value: number | null }[] = [];
  const monoHist: { date: ISODate; value: number | null }[] = [];

  let acute = 0;
  let chronic = 0;
  const out: DayMetric[] = [];

  for (const date of days) {
    const load = loadByDate.get(date) ?? 0;
    acute = load * LAMBDA_ACUTE + acute * (1 - LAMBDA_ACUTE);
    chronic = load * LAMBDA_CHRONIC + chronic * (1 - LAMBDA_CHRONIC);

    const elapsed = diffDays(first, date);
    // 最古の記録日を1日目として数える。28日分揃うのは diffDays が 27 の日。
    const recordedDays = elapsed + 1;
    const acwr = recordedDays >= MIN_DAYS_FOR_ACWR && chronic > 0 ? acute / chronic : null;

    const last7 = eachDay(addDays(date, -6), date).map((d) => loadByDate.get(d) ?? 0);
    const mono = elapsed >= 6 ? monotony(last7) : null;
    const str = elapsed >= 6 ? strain(last7) : null;

    const checkin = checkinByDate.get(date);
    const hooper = checkin ? hooperIndex(checkin) : null;
    const sleep = checkin ? checkin.sleepHours : null;
    const cmjDev = cmjDeviationPct(store.jumpTests, date);
    const acwrDev = acwr === null ? null : Math.abs(acwr - 1.0);

    hooperHist.push({ date, value: hooper });
    sleepHist.push({ date, value: sleep });
    cmjHist.push({ date, value: cmjDev });
    acwrDevHist.push({ date, value: acwrDev });
    monoHist.push({ date, value: mono });

    const z: ReadinessInputs = {
      hooper: zOf(hooperHist, date, hooper),
      sleepHours: zOf(sleepHist, date, sleep),
      cmj: zOf(cmjHist, date, cmjDev),
      acwrDeviation: zOf(acwrDevHist, date, acwrDev),
      monotony: zOf(monoHist, date, mono),
    };
    // ACWR が確立していない期間はレディネスも出さない
    const readiness = acwr === null ? null : readinessScore(z, store.settings.readinessWeights);

    const lowerVl7d = eachDay(addDays(date, -6), date)
      .reduce((a, d) => a + (lowerVlByDate.get(d) ?? 0), 0);

    // 56日の窓が記録開始日より前まで届いているあいだは、存在しない日が 0 として
    // 中央値に混ざり基準が不当に低く出る。成熟するまで基準を出さない。
    const lowerVlBaseline = recordedDays < 56
      ? null
      : median(eachDay(addDays(date, -55), date).map((d) =>
          eachDay(addDays(d, -6), d).reduce((a, x) => a + (lowerVlByDate.get(x) ?? 0), 0)));

    const advice = generateAdvice({
      cmjDeviationPct: cmjDev,
      readiness,
      acwr,
      monotony: mono,
      soreness: checkin ? checkin.soreness : null,
      lowerVl7d,
      lowerVlBaseline,
    });

    out.push({
      date, load, acute, chronic, acwr,
      monotony: mono, strain: str,
      hooperIndex: hooper, readiness, lowerVl7d, advice,
    });
  }
  return out;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- metrics`
Expected: 10 件すべて PASS

- [ ] **Step 5: 全テストと型検査を通す**

Run: `npm test && npx tsc --noEmit`
Expected: 全件 PASS、型エラー 0 件

- [ ] **Step 6: コミット**

```bash
git add src/core/metrics.ts tests/metrics.test.ts
git commit -m "feat: 日次メトリクスの統合計算（保存せず毎回全期間を再計算）"
```

---

### Task 11: 永続化と種目プリセット

**Files:**
- Create: `src/db/store.ts`
- Create: `src/db/presets.ts`
- Test: `tests/store.test.ts`

**Interfaces:**
- Consumes: `Store`, `DEFAULT_SETTINGS`, `Exercise`（Task 1）
- Produces: `STORAGE_KEY`, `emptyStore(): Store`, `loadStore(storage: Storage): Store`, `saveStore(storage: Storage, s: Store): void`, `PRESET_EXERCISES: Omit<Exercise,'id'>[]`

- [ ] **Step 1: 失敗するテストを書く**

`tests/store.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { STORAGE_KEY, emptyStore, loadStore, saveStore } from '../src/db/store';
import { PRESET_EXERCISES } from '../src/db/presets';

/** localStorage 互換の最小実装。core と db をブラウザなしでテストするために使う。 */
class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

let storage: Storage;
beforeEach(() => { storage = new MemoryStorage(); });

describe('loadStore', () => {
  it('未保存なら種目プリセット入りの空ストアを返す', () => {
    const s = loadStore(storage);
    expect(s.version).toBe(1);
    expect(s.sessions).toEqual([]);
    expect(s.exercises).toHaveLength(PRESET_EXERCISES.length);
    expect(s.exercises.every((e) => e.id.length > 0)).toBe(true);
  });

  it('壊れた JSON なら空ストアに戻す（例外を投げない）', () => {
    storage.setItem(STORAGE_KEY, '{ not json');
    expect(() => loadStore(storage)).not.toThrow();
    expect(loadStore(storage).sessions).toEqual([]);
  });

  it('未知のバージョンなら空ストアに戻す', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 99 }));
    expect(loadStore(storage).version).toBe(1);
  });

  it('保存した内容をそのまま読み戻す', () => {
    const s = emptyStore();
    s.sessions.push({
      id: 'a', date: '2026-08-01', type: 'game', durationMin: 40, rpe: 8,
    });
    saveStore(storage, s);
    expect(loadStore(storage).sessions).toEqual(s.sessions);
  });

  it('欠けたフィールドは既定値で補う', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, sessions: [] }));
    const s = loadStore(storage);
    expect(s.checkins).toEqual([]);
    expect(s.settings.typeCoefficients.game).toBe(1.2);
  });
});

describe('PRESET_EXERCISES', () => {
  it('下肢4部位すべてを含む', () => {
    const cats = new Set(PRESET_EXERCISES.map((e) => e.category));
    for (const c of ['quad', 'hamstring', 'glute', 'calf']) {
      expect(cats.has(c as never)).toBe(true);
    }
  });

  it('種目名が重複しない', () => {
    const names = PRESET_EXERCISES.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- store`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/db/presets.ts`:

```ts
import type { Exercise } from '../core/types';

/** 初回起動時に登録する種目。空の状態から登録させると初日に離脱するため。 */
export const PRESET_EXERCISES: Omit<Exercise, 'id'>[] = [
  { name: 'バックスクワット', category: 'quad', isArchived: false },
  { name: 'フロントスクワット', category: 'quad', isArchived: false },
  { name: 'レッグプレス', category: 'quad', isArchived: false },
  { name: 'ブルガリアンスクワット', category: 'quad', isArchived: false },
  { name: 'ルーマニアンデッドリフト', category: 'hamstring', isArchived: false },
  { name: 'レッグカール', category: 'hamstring', isArchived: false },
  { name: 'デッドリフト', category: 'glute', isArchived: false },
  { name: 'ヒップスラスト', category: 'glute', isArchived: false },
  { name: 'カーフレイズ', category: 'calf', isArchived: false },
  { name: 'ベンチプレス', category: 'upper_push', isArchived: false },
  { name: 'ショルダープレス', category: 'upper_push', isArchived: false },
  { name: '懸垂', category: 'upper_pull', isArchived: false },
  { name: 'ベントオーバーロウ', category: 'upper_pull', isArchived: false },
  { name: 'プランク', category: 'core', isArchived: false },
  { name: 'パワークリーン', category: 'full', isArchived: false },
];
```

`src/db/store.ts`:

```ts
import { DEFAULT_SETTINGS } from '../core/types';
import type { Store } from '../core/types';
import { newId } from '../core/id';
import { PRESET_EXERCISES } from './presets';

export const STORAGE_KEY = 'baseline.v1';

export function emptyStore(): Store {
  return {
    version: 1,
    exercises: PRESET_EXERCISES.map((e) => ({ ...e, id: newId() })),
    checkins: [], sessions: [], liftSets: [], jumpTests: [], overrides: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

/** 読み込みは決して例外を投げない。壊れていたら空ストアに戻す。 */
export function loadStore(storage: Storage): Store {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return emptyStore();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyStore();
  }
  if (typeof parsed !== 'object' || parsed === null) return emptyStore();

  const p = parsed as Partial<Store>;
  if (p.version !== 1) return emptyStore();

  const base = emptyStore();
  return {
    version: 1,
    exercises: p.exercises ?? base.exercises,
    checkins: p.checkins ?? [],
    sessions: p.sessions ?? [],
    liftSets: p.liftSets ?? [],
    jumpTests: p.jumpTests ?? [],
    overrides: p.overrides ?? [],
    settings: {
      typeCoefficients: {
        ...DEFAULT_SETTINGS.typeCoefficients,
        ...(p.settings?.typeCoefficients ?? {}),
      },
      readinessWeights: {
        ...DEFAULT_SETTINGS.readinessWeights,
        ...(p.settings?.readinessWeights ?? {}),
      },
      notifyMorning: p.settings?.notifyMorning,
      seasonPhase: p.settings?.seasonPhase,
    },
  };
}

export function saveStore(storage: Storage, s: Store): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(s));
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- store`
Expected: 7 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/db/ tests/store.test.ts
git commit -m "feat: localStorage 永続化と種目プリセット（壊れた JSON でも起動する）"
```

---

### Task 12: エクスポートとインポート

PC とスマホでデータが共有されない設計なので、この往復が唯一の移行手段になる。往復テストで壊れないことを固める。

**Files:**
- Create: `src/db/io.ts`
- Test: `tests/io.test.ts`

**Interfaces:**
- Consumes: `Store`（Task 1）、`emptyStore`（Task 11）
- Produces: `exportJson(s: Store): string`, `importJson(text: string): { ok: true; store: Store } | { ok: false; error: string }`, `exportSessionsCsv(s: Store): string`

- [ ] **Step 1: 失敗するテストを書く**

`tests/io.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { exportJson, importJson, exportSessionsCsv } from '../src/db/io';
import { emptyStore } from '../src/db/store';

function populated() {
  const s = emptyStore();
  s.sessions.push(
    { id: 'a', date: '2026-08-01', type: 'game', durationMin: 40, rpe: 8, note: 'カンマ, と "引用符" を含む' },
    { id: 'b', date: '2026-08-02', type: 'lift_heavy', durationMin: 60, rpe: null },
  );
  s.checkins.push({
    id: 'c', date: '2026-08-01', sleepQuality: 3, stress: 2, soreness: 4, fatigue: 3,
    sleepHours: 6.5, createdAt: '2026-08-01T07:00:00',
  });
  return s;
}

describe('往復', () => {
  it('エクスポートしてインポートすると元に戻る', () => {
    const before = populated();
    const result = importJson(exportJson(before));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.store).toEqual(before);
  });
});

describe('importJson', () => {
  it('壊れた JSON はエラーを返す（例外を投げない）', () => {
    const r = importJson('{ broken');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('読み取れません');
  });

  it('BASELINE のデータでなければエラーを返す', () => {
    const r = importJson(JSON.stringify({ hello: 'world' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('BASELINE');
  });
});

describe('exportSessionsCsv', () => {
  it('ヘッダ行と各セッションの行を出す', () => {
    const lines = exportSessionsCsv(populated()).trim().split('\n');
    expect(lines[0]).toBe('date,type,duration_min,rpe,jump_band,contact_level,note');
    expect(lines).toHaveLength(3);
  });

  it('カンマと引用符を含む値を正しくエスケープする', () => {
    const csv = exportSessionsCsv(populated());
    expect(csv).toContain('"カンマ, と ""引用符"" を含む"');
  });

  it('RPE 未入力は空欄にする', () => {
    const lines = exportSessionsCsv(populated()).trim().split('\n');
    expect(lines[2]).toBe('2026-08-02,lift_heavy,60,,,,');
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- io`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/db/io.ts`:

```ts
import type { Session, Store } from '../core/types';
import { emptyStore } from './store';

export function exportJson(s: Store): string {
  return JSON.stringify(s, null, 2);
}

export function importJson(
  text: string,
): { ok: true; store: Store } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'ファイルを読み取れません。JSON として壊れています。' };
  }
  if (typeof parsed !== 'object' || parsed === null || (parsed as Store).version !== 1) {
    return { ok: false, error: 'BASELINE のエクスポートファイルではありません。' };
  }

  const base = emptyStore();
  const p = parsed as Partial<Store>;
  return {
    ok: true,
    store: {
      version: 1,
      exercises: p.exercises ?? base.exercises,
      checkins: p.checkins ?? [],
      sessions: p.sessions ?? [],
      liftSets: p.liftSets ?? [],
      jumpTests: p.jumpTests ?? [],
      overrides: p.overrides ?? [],
      settings: p.settings ?? base.settings,
    },
  };
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportSessionsCsv(store: Store): string {
  const header = 'date,type,duration_min,rpe,jump_band,contact_level,note';
  const rows = [...store.sessions]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s: Session) => [
      s.date, s.type, s.durationMin, s.rpe,
      s.jumpBand, s.contactLevel, s.note,
    ].map(csvCell).join(','));
  return [header, ...rows].join('\n') + '\n';
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- io`
Expected: 6 件すべて PASS

- [ ] **Step 5: コミット**

```bash
git add src/db/io.ts tests/io.test.ts
git commit -m "feat: JSON エクスポート/インポートと CSV 書き出し"
```

---

### Task 13: グラフの座標計算と SVG 生成

このアプリの署名要素。**縦軸を 0 起点にすることで、2本の線の高さの比がそのまま ACWR になる**という性質を、テストで固定する。

**Files:**
- Create: `src/ui/chart.ts`
- Test: `tests/chart.test.ts`

**Interfaces:**
- Consumes: `DayMetric`（Task 10）、`acwrBand`（Task 5）
- Produces: `type ChartGeom = { lineTop: number; lineBottom: number; barTop: number; barBottom: number; cx(i: number): number; yLine(v: number): number; yBar(v: number): number }`, `chartGeometry(days: DayMetric[], todayPending: boolean): ChartGeom`, `renderChart(days: DayMetric[], opts: { pending: boolean; daysUntilBaseline: number | null }): string`

- [ ] **Step 1: 失敗するテストを書く**

`tests/chart.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { chartGeometry, renderChart } from '../src/ui/chart';
import type { DayMetric } from '../src/core/metrics';

function day(over: Partial<DayMetric>): DayMetric {
  return {
    date: '2026-08-01', load: 500, acute: 400, chronic: 350, acwr: 400 / 350,
    monotony: 1.5, strain: 1000, hooperIndex: 12, readiness: 60,
    lowerVl7d: 0, advice: [], ...over,
  };
}

const days: DayMetric[] = Array.from({ length: 28 }, (_, i) =>
  day({ date: `2026-08-${String(i + 1).padStart(2, '0')}`, load: i % 3 === 0 ? 0 : 600 }),
);

describe('chartGeometry', () => {
  it('急性と慢性の「軸からの高さの比」が ACWR に一致する', () => {
    const g = chartGeometry(days, false);
    const last = days.at(-1)!;
    const hAcute = g.lineBottom - g.yLine(last.acute);
    const hChronic = g.lineBottom - g.yLine(last.chronic);
    expect(hAcute / hChronic).toBeCloseTo(last.acwr!, 10);
  });

  it('縦軸が 0 起点である（値 0 が軸上に来る）', () => {
    const g = chartGeometry(days, false);
    expect(g.yLine(0)).toBeCloseTo(g.lineBottom, 10);
    expect(g.yBar(0)).toBeCloseTo(g.barBottom, 10);
  });

  it('折れ線と棒は領域が重ならない', () => {
    const g = chartGeometry(days, false);
    expect(g.lineBottom).toBeLessThan(g.barTop);
  });

  it('全日が負荷 0 でも NaN を出さない', () => {
    const zero = days.map((d) => day({ ...d, load: 0, acute: 0, chronic: 0, acwr: null }));
    const g = chartGeometry(zero, false);
    expect(Number.isFinite(g.yLine(0))).toBe(true);
    expect(Number.isFinite(g.yBar(0))).toBe(true);
  });
});

describe('renderChart', () => {
  it('NaN を含まない SVG を返す', () => {
    const svg = renderChart(days, { pending: false, daysUntilBaseline: null });
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('NaN');
  });

  it('急性は実線、慢性は破線（色だけに頼らない）', () => {
    const svg = renderChart(days, { pending: false, daysUntilBaseline: null });
    expect(svg).toMatch(/class="line chronic"[^>]*stroke-dasharray/);
    expect(svg).not.toMatch(/class="line acute"[^>]*stroke-dasharray/);
  });

  it('28日未満は「基準を作成中」の文言を出す', () => {
    const svg = renderChart(days.slice(0, 10), { pending: false, daysUntilBaseline: 18 });
    expect(svg).toContain('基準を作成中');
    expect(svg).toContain('あと18日');
  });

  it('スクリーンリーダー向けの要約を持つ', () => {
    const svg = renderChart(days, { pending: false, daysUntilBaseline: null });
    expect(svg).toMatch(/role="img"/);
    expect(svg).toMatch(/aria-label="[^"]*ACWR/);
  });

  it('データが空でも例外を投げない', () => {
    expect(() => renderChart([], { pending: false, daysUntilBaseline: 28 })).not.toThrow();
  });
});
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npm test -- chart`
Expected: FAIL（モジュール未解決）

- [ ] **Step 3: 実装する**

`src/ui/chart.ts`:

```ts
import type { DayMetric } from '../core/metrics';
import { acwrBand } from '../core/ewma';

const W = 700;
const H = 330;
const PAD_L = 14;
const PAD_R = 14;

export type ChartGeom = {
  lineTop: number; lineBottom: number;
  barTop: number; barBottom: number;
  cx(i: number): number;
  yLine(v: number): number;
  yBar(v: number): number;
};

/**
 * 上段=急性/慢性、下段=日次負荷。x 軸だけ共有する。
 * 両方とも縦軸を 0 起点にしているため、上段では
 * 「急性の高さ ÷ 慢性の高さ = ACWR」が厳密に成立する。
 */
export function chartGeometry(days: DayMetric[], todayPending: boolean): ChartGeom {
  const lineTop = 18;
  const lineBottom = 190;
  const barTop = 220;
  const barBottom = 290;

  const n = Math.max(days.length, 1);
  const iw = (W - PAD_L - PAD_R) / n;

  const maxLine = Math.max(1, ...days.map((d) => Math.max(d.acute, d.chronic))) * 1.08;
  const maxBar = Math.max(1, ...days.map((d) => d.load)) * 1.08;

  return {
    lineTop, lineBottom, barTop, barBottom,
    cx: (i) => PAD_L + iw * i + iw / 2,
    yLine: (v) => lineBottom - (lineBottom - lineTop) * (v / maxLine),
    yBar: (v) => barBottom - (barBottom - barTop) * (v / maxBar),
  };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

export function renderChart(
  days: DayMetric[],
  opts: { pending: boolean; daysUntilBaseline: number | null },
): string {
  const g = chartGeometry(days, opts.pending);
  const n = days.length;
  const iw = (W - PAD_L - PAD_R) / Math.max(n, 1);
  const bw = iw * 0.56;

  const last = days.at(-1);
  const acwr = last?.acwr ?? null;
  const band = acwr === null ? null : acwrBand(acwr);
  const fill = band ? `var(--${band.color})` : 'var(--dim)';

  const label = acwr === null
    ? `直近${n}日の負荷。慢性負荷の基準を作成中です。`
    : `直近${n}日の負荷。ACWR ${acwr.toFixed(2)}、${band!.label}。`;

  const pa = days.map((d, i) => `${g.cx(i).toFixed(1)},${g.yLine(d.acute).toFixed(1)}`);
  const pc = days.map((d, i) => `${g.cx(i).toFixed(1)},${g.yLine(d.chronic).toFixed(1)}`);

  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;

  if (n > 0) {
    s += `<path class="gap" d="M${pa.join(' L')} L${[...pc].reverse().join(' L')} Z" `
      + `fill="${fill}" opacity=".2"/>`;
    s += `<polyline class="line chronic" points="${pc.join(' ')}" fill="none" `
      + `stroke="var(--dim)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    s += `<polyline class="line acute" points="${pa.join(' ')}" fill="none" `
      + `stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }

  if (opts.daysUntilBaseline !== null) {
    s += `<text x="${PAD_L}" y="${g.lineTop + 12}" fill="var(--faint)" `
      + `font-family="var(--font-mono)" font-size="11">基準を作成中 あと${opts.daysUntilBaseline}日</text>`;
  }

  s += `<text x="${PAD_L}" y="${g.barTop - 9}" fill="var(--faint)" `
    + `font-family="var(--font-mono)" font-size="9.5" letter-spacing=".1em">日次負荷 AU</text>`;

  days.forEach((d, i) => {
    const x = (g.cx(i) - bw / 2).toFixed(1);
    const w = bw.toFixed(1);
    if (opts.pending && i === n - 1) {
      s += `<rect class="bar pending" x="${x}" y="${g.barBottom - 15}" width="${w}" `
        + `height="15" rx="1" fill="none" stroke="var(--bar-today)" stroke-dasharray="2 2"/>`;
    } else if (d.load > 0) {
      const y = g.yBar(d.load);
      s += `<rect class="bar" data-date="${d.date}" x="${x}" y="${y.toFixed(1)}" width="${w}" `
        + `height="${(g.barBottom - y).toFixed(1)}" rx="1" fill="var(--bar)"/>`;
    } else {
      s += `<rect class="bar rest" data-date="${d.date}" x="${x}" y="${g.barBottom - 2}" `
        + `width="${w}" height="2" fill="var(--bar)" opacity=".5"/>`;
    }
  });

  s += `<line x1="${PAD_L}" y1="${g.barBottom}" x2="${W - PAD_R}" y2="${g.barBottom}" `
    + `stroke="var(--edge)" stroke-width="1"/>`;
  s += `</svg>`;
  return s;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npm test -- chart`
Expected: 9 件すべて PASS

- [ ] **Step 5: 全テストを通す**

Run: `npm test && npx tsc --noEmit`
Expected: 全件 PASS、型エラー 0 件

- [ ] **Step 6: コミット**

```bash
git add src/ui/chart.ts tests/chart.test.ts
git commit -m "feat: グラフの座標計算（線の高さの比が ACWR に一致することをテストで固定）"
```

---

### Task 14: UI シェル（トークン・ルーティング・下タブ・トースト）

UI タスクには自動テストを置かない（仕様書 §9）。代わりに各タスクの検証手順で、ブラウザ上の実測値を確認する。

**Files:**
- Create: `src/ui/tokens.css`
- Create: `src/ui/router.ts`
- Create: `src/ui/nav.ts`
- Create: `src/ui/toast.ts`
- Modify: `src/main.ts`
- Modify: `index.html`

**Interfaces:**
- Consumes: なし
- Produces: `type Route = { name: 'home'|'record'|'history'|'week'|'settings'; param?: string }`, `currentRoute(): Route`, `navigate(path: string): void`, `onRouteChange(fn: (r: Route) => void): void`, `renderNav(active: Route['name']): string`, `showToast(message: string): void`

- [ ] **Step 1: トークンを書く**

`src/ui/tokens.css` — 仕様書 §7.1 の値をそのまま CSS 変数にする。

```css
:root {
  --ground:#0F1417; --plate:#171D21; --plate-2:#1E262B; --edge:#262F35;
  --ink:#E8EDEF; --dim:#8A959C; --faint:#828E95;
  --blue:#3D97E0; --green:#18A45C; --yellow:#F0C419; --orange:#EE7B2B; --red:#E85045;
  --bar:#38454D; --bar-today:#2A343A;

  --font-cond:"IBM Plex Sans Condensed","Arial Narrow",system-ui,sans-serif;
  --font-mono:"IBM Plex Mono",ui-monospace,Consolas,monospace;
  --font-jp:"IBM Plex Sans JP",system-ui,"Yu Gothic UI","Meiryo",sans-serif;

  --r:3px;
  --z-content:0; --z-header:10; --z-nav:20; --z-scrim:30; --z-sheet:40; --z-toast:60;
  --nav-h:58px;
}

:root[data-theme="light"] {
  --ground:#E4E8E5; --plate:#F4F7F4; --plate-2:#EAEEEB; --edge:#CBD3CE;
  --ink:#121A1D; --dim:#5C686E; --faint:#5A6569;
  --blue:#14619E; --green:#0F7A44; --yellow:#7F5E05; --orange:#9E4C0F; --red:#C42A20;
  --bar:#B9C3BD; --bar-today:#D4DCD7;
}

* { box-sizing:border-box; }

body {
  margin:0; background:var(--ground); color:var(--ink);
  font-family:var(--font-jp); font-size:16px; line-height:1.6;
  -webkit-font-smoothing:antialiased;
  /* 下タブに隠れないよう、コンテンツ側に余白を確保する */
  padding-bottom:calc(var(--nav-h) + env(safe-area-inset-bottom));
}

.num { font-family:var(--font-mono); font-variant-numeric:tabular-nums; }
.label {
  font-family:var(--font-cond); font-weight:700; font-size:11px;
  letter-spacing:.14em; text-transform:uppercase; color:var(--faint);
}

button, input, select { font-family:inherit; font-size:16px; }
button { cursor:pointer; touch-action:manipulation; }
:focus-visible { outline:2px solid var(--blue); outline-offset:2px; }

/* タッチ目標の最低寸法 */
.tap { min-height:44px; min-width:44px; }

@media (prefers-reduced-motion:reduce) {
  *, *::before, *::after {
    animation-duration:.001ms !important; animation-iteration-count:1 !important;
    transition-duration:.001ms !important;
  }
}
```

- [ ] **Step 2: ルーターと下タブとトーストを書く**

`src/ui/router.ts`:

```ts
export type RouteName = 'home' | 'record' | 'history' | 'week' | 'settings';
export type Route = { name: RouteName; param?: string };

const NAMES: RouteName[] = ['home', 'record', 'history', 'week', 'settings'];

export function currentRoute(): Route {
  const hash = location.hash.replace(/^#\/?/, '');
  const [name, param] = hash.split('/');
  if (NAMES.includes(name as RouteName)) return { name: name as RouteName, param };
  return { name: 'home' };
}

export function navigate(path: string): void {
  location.hash = `#/${path}`;
}

export function onRouteChange(fn: (r: Route) => void): void {
  window.addEventListener('hashchange', () => fn(currentRoute()));
}
```

`src/ui/nav.ts` — アイコンはインライン SVG。絵文字は使わない。現在地は色・太さ・上端インジケータの3つで示す。

```ts
import type { RouteName } from './router';

const ICONS: Record<RouteName, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/>',
  record: '<path d="M12 5v14M5 12h14"/>',
  history: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  week: '<path d="M4 20V10M10 20V4M16 20v-8M22 20h-20"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
};

const LABELS: Record<RouteName, string> = {
  home: 'ホーム', record: '記録', history: '履歴', week: '週次', settings: '設定',
};

export function renderNav(active: RouteName): string {
  const items = (Object.keys(LABELS) as RouteName[]).map((name) => {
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
```

`src/ui/nav.css`（`tokens.css` の末尾に追記してよい）:

```css
.nav {
  position:fixed; left:0; right:0; bottom:0; z-index:var(--z-nav);
  display:grid; grid-template-columns:repeat(5,1fr);
  background:var(--plate); border-top:1px solid var(--edge);
  padding-bottom:env(safe-area-inset-bottom);
}
.nav-item {
  display:flex; flex-direction:column; align-items:center; justify-content:center;
  gap:3px; padding:8px 0 9px; text-decoration:none;
  color:var(--dim); font-size:11px; position:relative;
}
.nav-item svg { width:22px; height:22px; }
.nav-item.on { color:var(--ink); font-weight:600; }
.nav-item.on::before {
  content:""; position:absolute; top:0; left:22%; right:22%;
  height:2px; background:var(--ink);
}
```

`src/ui/toast.ts` — フォーカスを奪わず、`aria-live` で読み上げる。

```ts
let timer: number | undefined;

export function showToast(message: string): void {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('on');
  window.clearTimeout(timer);
  timer = window.setTimeout(() => el!.classList.remove('on'), 3500);
}
```

```css
#toast {
  position:fixed; z-index:var(--z-toast);
  left:50%; transform:translateX(-50%);
  bottom:calc(var(--nav-h) + env(safe-area-inset-bottom) + 12px);
  background:var(--plate-2); color:var(--ink);
  border:1px solid var(--edge); border-radius:var(--r);
  padding:11px 16px; font-size:14px; max-width:90vw;
  opacity:0; pointer-events:none; transition:opacity .18s ease;
}
#toast.on { opacity:1; }
```

- [ ] **Step 3: main.ts で組み立てる**

`src/main.ts`:

```ts
import './ui/tokens.css';
import { currentRoute, onRouteChange } from './ui/router';
import type { Route } from './ui/router';
import { renderNav } from './ui/nav';
import { loadStore } from './db/store';

const app = document.getElementById('app')!;
const store = loadStore(localStorage);

function render(route: Route): void {
  const body = `<main class="screen"><h1>${route.name}</h1></main>`;
  app.innerHTML = body + renderNav(route.name);
  // 画面遷移後、スクリーンリーダーのフォーカスを本文先頭に移す
  const main = app.querySelector('main');
  if (main) { main.setAttribute('tabindex', '-1'); (main as HTMLElement).focus(); }
}

render(currentRoute());
onRouteChange(render);
console.log('sessions:', store.sessions.length);
```

- [ ] **Step 4: ブラウザで検証する**

Run: `npm run dev`

ブラウザで以下を確認する。

1. 下タブが5つ出て、タップすると URL が `#/record` のように変わる
2. ブラウザの戻るボタンで前のタブに戻る
3. `#/history/2026-08-03` を直接開いても履歴タブが選択される
4. DevTools のコンソールで次を実行し、すべて条件を満たすこと

```js
// タッチ目標 44px 以上、隣接間隔 8px 以上
[...document.querySelectorAll('.nav-item')].map(e => e.getBoundingClientRect().height)
// → すべて 44 以上

// z-index が規定の6値のみ
getComputedStyle(document.querySelector('.nav')).zIndex // → "20"

// 下タブにコンテンツが隠れていない
getComputedStyle(document.body).paddingBottom // → "58px" 以上
```

5. 375px 幅で横スクロールが出ないこと: `document.documentElement.scrollWidth <= window.innerWidth`

- [ ] **Step 5: コミット**

```bash
git add src/ui/ src/main.ts index.html
git commit -m "feat: UI シェル（トークン、ハッシュルーティング、下タブ、トースト）"
```

---

### Task 15: 朝チェックイン

目標は20秒。初期値を前回値にして、指を置き換えるだけで終わるようにする。

**Files:**
- Create: `src/ui/checkin.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `Checkin`, `Score7`（Task 1）、`loadStore`/`saveStore`（Task 11）、`showToast`（Task 14）、`toISODate`（Task 2）
- Produces: `renderCheckin(store: Store, date: ISODate): string`, `bindCheckin(root: HTMLElement, store: Store, date: ISODate, onSaved: () => void): void`

- [ ] **Step 1: 画面を書く**

`src/ui/checkin.ts` の骨子。4項目は `input[type=range]`、睡眠時間は ± ボタン。

```ts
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
  const last = [...store.checkins].sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1);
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

  return `<main class="screen">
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
    const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    submit.disabled = true;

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
    submit.disabled = false;
    onSaved();
  });
}
```

対応する CSS を `tokens.css` に追記する。スライダーのつまみは44px確保する。

```css
.screen { padding:20px 16px; max-width:520px; margin:0 auto; }
.field { margin-bottom:22px; }
.row { display:flex; align-items:baseline; justify-content:space-between; }
.unit { font-size:11px; color:var(--dim); margin-left:2px; }
.hint { margin:6px 0 0; font-size:12px; color:var(--dim); }
.slider { width:100%; height:44px; accent-color:var(--ink); }
.stepper { display:flex; align-items:center; gap:8px; margin-top:8px; }
.stepper button {
  width:52px; height:52px; font-size:22px; background:var(--plate-2);
  color:var(--ink); border:1px solid var(--edge); border-radius:var(--r);
}
.stepper input {
  flex:1; height:52px; text-align:center; font-size:18px;
  background:var(--plate); color:var(--ink);
  border:1px solid var(--edge); border-radius:var(--r);
}
.btn {
  width:100%; padding:15px 16px; border-radius:var(--r);
  background:var(--plate-2); color:var(--ink); border:1px solid var(--edge);
}
.btn.primary { background:var(--ink); color:var(--ground); border-color:var(--ink); font-weight:600; }
.btn:disabled { opacity:.45; cursor:default; }
```

- [ ] **Step 2: main.ts から呼ぶ**

`render()` の `route.name === 'home'` 分岐の前に、`#/checkin` ではなくホームからの導線として扱う。ここでは `record` タブ配下に置かず、独立ルート `#/checkin` を追加する。`router.ts` の `NAMES` に `'checkin'` を追加し、`RouteName` にも足す。下タブには出さない（下タブは5つのまま）。

- [ ] **Step 3: ブラウザで検証する**

Run: `npm run dev`

1. `#/checkin` を開き、スライダー4本と睡眠時間の ± が出ること
2. スライダーを動かすと右上の数値が即座に変わること
3. 保存するとトーストが3.5秒で消えること。**トーストがフォーカスを奪わないこと**（保存ボタンにフォーカスが残る）
4. 再読み込みすると保存値が初期値として入っていること
5. DevTools で確認する

```js
// 入力欄が16px以上（iOS の自動ズーム回避）
[...document.querySelectorAll('input,button')].map(e => getComputedStyle(e).fontSize)
// → すべて "16px" 以上

// タッチ目標
[...document.querySelectorAll('.tap')].map(e => e.getBoundingClientRect().height)
// → すべて 44 以上

// aria-live
document.getElementById('toast').getAttribute('aria-live') // → "polite"
```

- [ ] **Step 4: コミット**

```bash
git add src/ui/checkin.ts src/ui/router.ts src/main.ts src/ui/tokens.css
git commit -m "feat: 朝チェックイン（前回値を初期値にする）"
```

---

### Task 16: セッション記録

種別を選んでから分岐する。ウエイトは**前回のセット構成を丸ごと複製**して出す。RPE は 2段組（6＋5）で高さ48px。

**Files:**
- Create: `src/ui/session.ts`
- Create: `src/ui/rpe.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `Session`, `LiftSet`, `SessionType`（Task 1）、`saveStore`（Task 11）、`showToast`（Task 14）
- Produces: `renderRpeGrid(name: string, value: number|null): string`, `renderSessionPicker(): string`, `renderBasketForm(store: Store, date: ISODate): string`, `renderLiftForm(store: Store, date: ISODate): string`, `lastSetsFor(store: Store, exerciseId: string): LiftSet[]`

- [ ] **Step 1: RPE 入力を書く**

`src/ui/rpe.ts` — 11個を1列にすると1個36pxで44pxを下回るため、6＋5の2段組にする。

```ts
const RPE_LABELS: Record<number, string> = {
  0: '完全休息', 1: '非常に楽', 2: '楽', 3: '中程度', 4: 'ややきつい',
  5: 'きつい', 6: 'かなりきつい', 7: 'きつい・会話が困難',
  8: '非常にきつい', 9: '限界に近い', 10: '限界',
};

export function renderRpeGrid(name: string, value: number | null): string {
  const cells = Array.from({ length: 11 }, (_, i) => `
    <label class="rpe-cell">
      <input type="radio" name="${name}" value="${i}" ${value === i ? 'checked' : ''} />
      <span class="num">${i}</span>
    </label>`).join('');
  const desc = value === null ? '未選択' : `${value} = ${RPE_LABELS[value]}`;
  return `<fieldset class="rpe">
    <legend>RPE（主観的運動強度）</legend>
    <div class="rpe-grid">${cells}</div>
    <p class="hint" id="${name}-desc" aria-live="polite">${desc}</p>
  </fieldset>`;
}

export { RPE_LABELS };
```

```css
.rpe { border:none; padding:0; margin:0 0 22px; }
.rpe legend { padding:0; }
.rpe-grid { display:grid; grid-template-columns:repeat(6,1fr); gap:8px; margin-top:8px; }
.rpe-cell { position:relative; }
.rpe-cell input { position:absolute; opacity:0; width:100%; height:100%; margin:0; }
.rpe-cell span {
  display:flex; align-items:center; justify-content:center;
  height:48px; border:1px solid var(--edge); border-radius:var(--r);
  background:var(--plate); color:var(--ink); font-size:16px;
}
.rpe-cell input:checked + span {
  background:var(--ink); color:var(--ground); border-color:var(--ink); font-weight:600;
}
.rpe-cell input:focus-visible + span { outline:2px solid var(--blue); outline-offset:2px; }
```

- [ ] **Step 2: 種別選択とバスケ用フォームを書く**

`src/ui/session.ts` の骨子。

```ts
import type { ISODate, LiftSet, Session, SessionType, Store } from '../core/types';
import { newId } from '../core/id';
import { saveStore } from '../db/store';
import { showToast } from './toast';
import { renderRpeGrid, RPE_LABELS } from './rpe';

const TYPE_LABELS: Record<SessionType, string> = {
  game: '実戦・ゲーム', basketball: 'バスケ練習', skill: 'シューティング・スキル練',
  lift_heavy: 'ウエイト（高強度・低レップ）', lift_volume: 'ウエイト（中〜高レップ）',
  conditioning: 'コンディショニング', recovery: 'リカバリー',
};

const JUMP_BANDS = ['〜30', '30〜60', '60〜100', '100+'] as const;
const CONTACT = ['なし', '通常', '激しい'] as const;

export function renderSessionPicker(store: Store): string {
  const items = (Object.keys(TYPE_LABELS) as SessionType[]).map((t) => `
    <a class="type-item tap" href="#/record/${t}">
      <span>${TYPE_LABELS[t]}</span>
      <span class="num coef">×${store.settings.typeCoefficients[t].toFixed(1)}</span>
    </a>`).join('');
  return `<main class="screen">
    <h1 class="label">セッションを記録</h1>
    <p class="hint">種別ごとの補正係数を掛けて共通単位（AU）に換算します。</p>
    <div class="type-list">${items}</div>
  </main>`;
}

export function renderBasketForm(store: Store, date: ISODate, type: SessionType): string {
  return `<main class="screen">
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
```

保存処理は `rpeRecordedAt` を必ず記録する。

```ts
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
    jumpBand: fd.get('jump') === null ? undefined : Number(fd.get('jump')) as 0|1|2|3,
    contactLevel: fd.get('contact') === null ? undefined : Number(fd.get('contact')) as 0|1|2,
  };
  store.sessions = [...store.sessions, session];
  saveStore(localStorage, store);
  showToast('セッションを保存しました');
  return session;
}
```

- [ ] **Step 3: ウエイト用フォームと前回値の複製を書く**

```ts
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

/** 種目を選んだ時点で、前回のセット構成を丸ごと複製した行を出す。 */
export function renderSetRows(store: Store, exerciseId: string): string {
  const prev = lastSetsFor(store, exerciseId);
  const rows = (prev.length > 0 ? prev : [{ weightKg: 0, reps: 0 } as Partial<LiftSet>])
    .map((s, i) => `
    <div class="set-row" data-index="${i}">
      <span class="num set-no">${i + 1}</span>
      <label class="sr-only" for="w-${i}">${i + 1}セット目の重量(kg)</label>
      <input class="num" id="w-${i}" name="weight" type="text"
        inputmode="decimal" value="${s.weightKg ?? 0}" /><span class="unit">kg</span>
      <label class="sr-only" for="r-${i}">${i + 1}セット目のレップ数</label>
      <input class="num" id="r-${i}" name="reps" type="text"
        inputmode="numeric" value="${s.reps ?? 0}" /><span class="unit">回</span>
      <button type="button" class="tap remove" aria-label="${i + 1}セット目を削除">×</button>
    </div>`).join('');
  const note = prev.length > 0
    ? `<p class="hint">前回の構成を読み込みました。変更がなければそのまま保存できます。</p>`
    : `<p class="hint">この種目は初回です。</p>`;
  return `<div class="set-rows">${rows}</div>${note}
    <button type="button" class="btn tap" id="add-set">セットを追加</button>`;
}
```

`type="number"` は使わない（スピナーとホイールスクロールによる誤入力を招くため）。

```css
.set-row { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.set-row input { width:0; flex:1; height:48px; text-align:center;
  background:var(--plate); color:var(--ink);
  border:1px solid var(--edge); border-radius:var(--r); }
.set-no { width:20px; color:var(--faint); font-size:13px; }
.set-row .remove { width:44px; height:44px; background:none; border:none; color:var(--dim); }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); }
.chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; }
.chip input { position:absolute; opacity:0; }
.chip span { display:inline-flex; align-items:center; height:44px; padding:0 14px;
  border:1px solid var(--edge); border-radius:var(--r); background:var(--plate); }
.chip input:checked + span { background:var(--ink); color:var(--ground); border-color:var(--ink); }
.type-list { display:grid; gap:8px; }
.type-item { display:flex; justify-content:space-between; align-items:center;
  padding:15px 14px; background:var(--plate); border:1px solid var(--edge);
  border-radius:var(--r); color:var(--ink); text-decoration:none; }
.coef { color:var(--dim); font-size:13px; }
```

- [ ] **Step 4: ブラウザで検証する**

Run: `npm run dev`

1. `#/record` で種別7つが出て、それぞれに補正係数が表示されること
2. バスケ種別を選ぶとバスケ用フォーム、ウエイト種別を選ぶとウエイト用フォームに分岐すること
3. 同じ種目で2回記録し、2回目に**前回の重量とレップが入った行が出る**こと
4. RPE 未選択のまま保存でき、その記録の負荷が 0 として扱われること
5. DevTools で確認する

```js
// RPE ボタンが 44px 以上、間隔 8px 以上
const cells = [...document.querySelectorAll('.rpe-cell span')];
cells.map(e => e.getBoundingClientRect().height)          // → すべて 48
getComputedStyle(document.querySelector('.rpe-grid')).gap // → "8px"

// 数値入力が type="number" でないこと
[...document.querySelectorAll('.set-row input')].map(e => [e.type, e.inputMode])
// → [["text","decimal"], ["text","numeric"], ...]

// すべての入力にラベルが結び付いていること
[...document.querySelectorAll('input')].filter(e => e.type !== 'radio')
  .every(e => document.querySelector(`label[for="${e.id}"]`)) // → true
```

- [ ] **Step 5: コミット**

```bash
git add src/ui/session.ts src/ui/rpe.ts src/main.ts src/ui/tokens.css
git commit -m "feat: セッション記録（RPE 2段組、前回セット構成の複製）"
```

---

### Task 17: ダッシュボード

**Files:**
- Create: `src/ui/dashboard.ts`
- Modify: `src/main.ts`, `src/ui/tokens.css`

**Interfaces:**
- Consumes: `computeMetrics`/`DayMetric`（Task 10）、`renderChart`（Task 13）、`acwrBand`（Task 5）、`readinessStatus`（Task 8）
- Produces: `renderDashboard(store: Store, today: ISODate): string`, `bindDashboard(root: HTMLElement, store: Store, days: DayMetric[]): void`

- [ ] **Step 1: 画面を書く**

`src/ui/dashboard.ts`:

```ts
import type { ISODate, Store } from '../core/types';
import type { DayMetric } from '../core/metrics';
import { computeMetrics } from '../core/metrics';
import { acwrBand } from '../core/ewma';
import { readinessStatus } from '../core/readiness';
import { renderChart } from './chart';
import { weekdayJa, diffDays, addDays } from '../core/dates';

const WINDOW_DAYS = 28;

export function renderDashboard(store: Store, today: ISODate): string {
  const all = computeMetrics(store, today);

  // 記録が1件もない場合の空状態
  if (all.length === 0) {
    return `<main class="screen">
      <div class="empty">
        <p class="empty-title">まだ記録がありません</p>
        <p class="hint">朝チェックインから始めると、その日を起点に負荷の推移が作られます。</p>
        <a class="btn primary tap" href="#/checkin">朝チェックインを始める</a>
      </div>
    </main>`;
  }

  const days = all.slice(-WINDOW_DAYS);
  const last = all.at(-1)!;
  // metrics.ts と同じ数え方（最古の記録日が1日目）。ここがずれると表示だけ1日食い違う。
  const recordedDays = diffDays(all[0]!.date, today) + 1;
  const daysUntilBaseline = recordedDays >= 28 ? null : 28 - recordedDays;
  const todayPending = last.load === 0;

  const chart = renderChart(days, { pending: todayPending, daysUntilBaseline });

  const verdict = last.acwr === null
    ? `<span class="dot" style="background:var(--dim)"></span>
       <span class="cap">データ蓄積中</span>
       <span class="why">あと${daysUntilBaseline}日で判定できます</span>`
    : (() => {
        const b = acwrBand(last.acwr);
        return `<span class="dot" style="background:var(--${b.color})"></span>
          <span class="num verdict-num">${last.acwr.toFixed(2)}</span>
          <span class="cap" style="color:var(--${b.color})">${b.label}</span>
          <span class="why">2本の線の開き = ACWR</span>`;
      })();

  const w7 = all.slice(-7).reduce((a, d) => a + d.load, 0);
  const w7prev = all.slice(-14, -7).reduce((a, d) => a + d.load, 0);
  const delta = w7prev > 0 ? Math.round((w7 / w7prev - 1) * 100) : null;

  const readinessCell = last.readiness === null
    ? `<span class="val">—</span>`
    : (() => {
        const st = readinessStatus(last.readiness);
        return `<span class="val num">${Math.round(last.readiness)}<span class="unit">/100</span></span>
          <span class="ro-tag" style="color:var(--${st.color})">${st.label}</span>`;
      })();

  const checkin = store.checkins.find((c) => c.date === today);
  const sleepCell = checkin
    ? `<span class="val num">${checkin.sleepHours}<span class="unit">h</span> · ${checkin.soreness}<span class="unit">/7</span></span>`
    : `<span class="val">未入力</span>`;

  const advice = last.advice.map((a) => `
    <div class="adv ${a.severity}"><p>${a.message}</p></div>`).join('');

  // 未入力の促しは1行だけ。複数の催促は出さない。
  const missingRpe = store.sessions.some((s) => s.date === today && s.rpe === null);
  const nudge = !checkin
    ? '朝チェックインがまだです'
    : missingRpe ? '今日のセッションの RPE がまだです' : null;

  return `<main class="screen">
    <div class="top">
      <span class="wordmark">BASELINE</span>
      <span class="num today">${today.slice(5).replace('-', '/')} ${weekdayJa(today)}</span>
    </div>
    ${nudge ? `<div class="nudge"><span class="num k">未入力</span><span>${nudge}</span></div>` : ''}

    <section class="datum" aria-label="直近28日の負荷">
      <div class="datum-head">
        <span class="label">直近${days.length}日 / 負荷</span>
        <span class="legend">
          <span class="ac"><i></i>急性 7日</span><span class="ch"><i></i>慢性 28日</span>
        </span>
      </div>
      <div id="chart">${chart}</div>
      <div class="verdict">${verdict}</div>
      <div class="readouts">
        <div class="ro"><span class="label">レディネス</span>${readinessCell}</div>
        <div class="ro"><span class="label">7日負荷</span>
          <span class="val num">${w7.toLocaleString()}<span class="unit"> AU</span></span>
          ${delta === null ? '' : `<span class="delta num">${delta >= 0 ? '+' : ''}${delta}%</span>`}
        </div>
        <div class="ro"><span class="label">睡眠 / 筋肉痛</span>${sleepCell}</div>
      </div>
      <button class="btn-flat tap" id="toggle-table" aria-expanded="false">数値で見る</button>
      <div id="chart-table" hidden></div>
    </section>

    <div class="advice"><h2 class="label">今日の推奨</h2>${advice}</div>

    <div class="actions">
      <a class="btn tap ${checkin ? 'done' : ''}" href="#/checkin">
        ${checkin ? '朝チェックイン 済み' : '朝チェックイン'}</a>
      <a class="btn primary tap" href="#/record">セッションを記録</a>
    </div>

    <p class="foot">
      ACWR は傷害を予測する指標ではなく、負荷の変化率を見るための指標です。<br>
      本アプリの表示は医療的助言ではありません。
    </p>
  </main>`;
}
```

- [ ] **Step 2: グラフのタップと数値テーブルを実装する**

グラフ単体はスクリーンリーダーで読めないため、数値テーブルへの切り替えを用意する。棒のタップ領域は44pt未満なので、日付ごとの透明な広いヒット領域を重ねる。

```ts
export function bindDashboard(root: HTMLElement, store: Store, days: DayMetric[]): void {
  const toggle = root.querySelector<HTMLButtonElement>('#toggle-table');
  const table = root.querySelector<HTMLElement>('#chart-table');
  if (toggle && table) {
    toggle.addEventListener('click', () => {
      const open = table.hidden;
      table.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'グラフで見る' : '数値で見る';
      if (open && table.childElementCount === 0) {
        table.innerHTML = `<table class="data">
          <caption class="sr-only">直近${days.length}日の日次負荷と急性・慢性負荷</caption>
          <thead><tr><th scope="col">日付</th><th scope="col">日次負荷</th>
            <th scope="col">急性</th><th scope="col">慢性</th><th scope="col">ACWR</th></tr></thead>
          <tbody>${days.map((d) => `<tr>
            <th scope="row">${d.date.slice(5)}</th>
            <td class="num">${Math.round(d.load)}</td>
            <td class="num">${Math.round(d.acute)}</td>
            <td class="num">${Math.round(d.chronic)}</td>
            <td class="num">${d.acwr === null ? '—' : d.acwr.toFixed(2)}</td>
          </tr>`).join('')}</tbody></table>`;
      }
    });
  }

  // 棒をタップするとその日の内訳を出す
  root.querySelectorAll<SVGRectElement>('#chart rect[data-date]').forEach((rect) => {
    rect.style.cursor = 'pointer';
    rect.addEventListener('click', () => {
      const date = rect.dataset.date!;
      location.hash = `#/history/${date}`;
    });
  });
}
```

```css
.top { display:flex; align-items:baseline; justify-content:space-between; margin-bottom:18px; }
.wordmark { font-family:var(--font-cond); font-weight:700; font-size:13px;
  letter-spacing:.22em; }
.today { font-size:13px; color:var(--dim); }
.nudge { display:flex; align-items:center; gap:10px; font-size:14px;
  background:var(--plate); border:1px solid var(--edge); border-left:2px solid var(--yellow);
  padding:9px 12px; border-radius:var(--r); margin-bottom:18px; }
.nudge .k { font-size:11px; color:var(--yellow); letter-spacing:.06em; }
.datum { background:var(--plate); border:1px solid var(--edge);
  border-radius:var(--r); overflow:hidden; }
.datum-head { display:flex; justify-content:space-between; padding:12px 14px 0; }
.legend { display:flex; gap:12px; font-family:var(--font-mono); font-size:10px; color:var(--faint); }
.legend i { display:inline-block; width:12px; border-top:2px solid currentColor;
  vertical-align:middle; margin-right:4px; }
.legend .ac { color:var(--ink); } .legend .ch { color:var(--dim); }
.legend .ch i { border-top-style:dashed; }
.verdict { display:flex; align-items:center; gap:10px; padding:11px 14px;
  border-top:1px solid var(--edge); }
.verdict .dot { width:9px; height:9px; border-radius:50%; flex:none; }
.verdict-num { font-weight:600; font-size:22px; }
.verdict .cap { font-family:var(--font-cond); font-weight:700; font-size:11px;
  letter-spacing:.14em; }
.verdict .why { margin-left:auto; font-size:12px; color:var(--dim); }
.readouts { display:grid; grid-template-columns:repeat(3,1fr); gap:1px;
  background:var(--edge); border-top:1px solid var(--edge); }
.ro { background:var(--plate); padding:11px 12px 12px; }
.ro .val { font-family:var(--font-mono); font-weight:500; font-size:17px;
  font-variant-numeric:tabular-nums; display:block; }
.ro-tag { font-family:var(--font-cond); font-size:10px; letter-spacing:.12em; }
.delta { font-size:10px; color:var(--dim); margin-left:5px; }
.btn-flat { width:100%; padding:11px; background:none; border:none;
  border-top:1px solid var(--edge); color:var(--dim); font-size:13px; }
.data { width:100%; border-collapse:collapse; font-size:13px; }
.data th, .data td { padding:6px 8px; border-bottom:1px solid var(--edge); text-align:right; }
.data th[scope=row] { text-align:left; color:var(--dim); }
#chart-table { max-height:320px; overflow:auto; }
.advice { margin-top:20px; }
.adv { padding:11px 13px; background:var(--plate); border:1px solid var(--edge);
  border-radius:var(--r); margin-bottom:8px; }
.adv p { margin:0; font-size:14px; line-height:1.6; }
.adv.high { border-left:2px solid var(--red); }
.adv.mid { border-left:2px solid var(--yellow); }
.adv.low { border-left:2px solid var(--green); }
.actions { display:grid; gap:9px; margin-top:22px; }
.actions .btn { text-decoration:none; display:flex; align-items:center; justify-content:center; }
.btn.done { color:var(--dim); }
.foot { margin-top:26px; font-size:11px; color:var(--faint); line-height:1.7; }
.empty { text-align:center; padding:56px 0; }
.empty-title { font-size:17px; margin:0 0 6px; }
```

- [ ] **Step 3: ブラウザで検証する**

Run: `npm run dev`

1. 記録ゼロの状態で「まだ記録がありません」と開始ボタンが出ること
2. 1件記録すると、慢性線が破線＋「基準を作成中 あと27日」になり、判定が「データ蓄積中」になること
3. DevTools のコンソールで28日分のダミーを流し込み、ACWR が出ることを確認する

```js
const s = JSON.parse(localStorage.getItem('baseline.v1'));
const iso = n => new Date(Date.now() - n*86400000).toISOString().slice(0,10);
s.sessions = Array.from({length:28},(_,i)=>({
  id:crypto.randomUUID(), date:iso(27-i), type:'basketball',
  durationMin: i%3===0?0:90, rpe: i%3===0?null:6,
})).filter(x=>x.durationMin>0);
localStorage.setItem('baseline.v1', JSON.stringify(s));
location.reload();
```

4. 「数値で見る」を押すとテーブルが出て、`aria-expanded` が `true` に変わること
5. 棒をタップすると `#/history/YYYY-MM-DD` に遷移すること
6. 推奨が**最大2件**しか出ないこと。「予定通り実施可」が他の推奨と並ばないこと
7. コントラストを実測する

```js
function lum(c){const m=c.match(/\d+/g).map(Number).map(v=>{v/=255;
  return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});
  return 0.2126*m[0]+0.7152*m[1]+0.0722*m[2];}
function cr(a,b){const l1=lum(a),l2=lum(b);
  return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2);}
const plate = getComputedStyle(document.querySelector('.datum')).backgroundColor;
[...document.querySelectorAll('.label,.hint,.why,.delta,.foot')]
  .map(e => cr(getComputedStyle(e).color, plate))
// → すべて 4.5 以上
```

`data-theme="light"` に切り替えて同じ測定を繰り返す。

- [ ] **Step 4: コミット**

```bash
git add src/ui/dashboard.ts src/main.ts src/ui/tokens.css
git commit -m "feat: ダッシュボード（開きのグラフ、数値テーブル切替、3種の空状態）"
```

---

### Task 18: 履歴カレンダーと記録の編集・削除

削除は確認を挟み、5秒間の取り消しを出す。日々の記録は再入力の手間が大きい。

**Files:**
- Create: `src/ui/history.ts`
- Modify: `src/main.ts`, `src/ui/tokens.css`

**Interfaces:**
- Consumes: `computeMetrics`（Task 10）、`saveStore`（Task 11）、`showToast`（Task 14）、`eachDay`/`addDays`（Task 2）
- Produces: `renderHistory(store: Store, month: string): string`, `renderDayDetail(store: Store, date: ISODate): string`, `deleteSessionWithUndo(store: Store, id: string, onChange: () => void): void`

- [ ] **Step 1: カレンダーと日別詳細を書く**

`src/ui/history.ts` の骨子。負荷の色濃度でヒートマップにするが、**色だけに頼らず各セルに数値も入れる**。

```ts
import type { ISODate, Session, Store } from '../core/types';
import { computeMetrics } from '../core/metrics';
import { addDays, eachDay, toISODate, weekdayJa } from '../core/dates';
import { saveStore } from '../db/store';
import { showToast } from './toast';

/** 負荷を 0〜4 の5段階に量子化する。最大値はその月の最大負荷。 */
function level(load: number, max: number): number {
  if (load <= 0) return 0;
  return Math.min(4, Math.ceil((load / Math.max(max, 1)) * 4));
}

/** その月の末日を返す。 */
function lastDayOfMonth(month: string): ISODate {
  const [y, m] = month.split('-').map(Number);
  const nextMonthFirst = m === 12
    ? `${y! + 1}-01-01`
    : `${y}-${String(m! + 1).padStart(2, '0')}-01`;
  return addDays(nextMonthFirst, -1);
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

  return `<main class="screen">
    <h1 class="label">履歴 ${month.replace('-', '年')}月</h1>
    <div class="cal-nav">
      <a class="btn tap" href="#/history/${addDays(first, -1).slice(0, 7)}">前の月</a>
      <a class="btn tap" href="#/history/${addDays(lastDay, 1).slice(0, 7)}">次の月</a>
    </div>
    <div class="cal">${cells}</div>
    <p class="hint">色の濃さは日次負荷の大きさ。数値も併記しています。</p>
  </main>`;
}

export function renderDayDetail(store: Store, date: ISODate): string {
  const sessions = store.sessions.filter((s) => s.date === date);
  const checkin = store.checkins.find((c) => c.date === date);

  if (sessions.length === 0 && !checkin) {
    return `<main class="screen">
      <h1 class="label">${date} (${weekdayJa(date)})</h1>
      <div class="empty">
        <p class="empty-title">この日は記録なし</p>
        <a class="btn primary tap" href="#/record">この日の記録を追加</a>
      </div>
    </main>`;
  }

  const rows = sessions.map((s) => `
    <li class="rec">
      <div>
        <span class="rec-type">${s.type}</span>
        <span class="num rec-detail">${s.durationMin}分 · RPE ${s.rpe ?? '未入力'}</span>
      </div>
      <button class="danger tap" data-delete="${s.id}"
        aria-label="このセッションを削除">削除</button>
    </li>`).join('');

  return `<main class="screen">
    <h1 class="label">${date} (${weekdayJa(date)})</h1>
    ${checkin ? `<p class="hint">Hooper 合計 ${
      checkin.sleepQuality + checkin.stress + checkin.soreness + checkin.fatigue
    } / 睡眠 ${checkin.sleepHours}h</p>` : ''}
    <ul class="rec-list">${rows}</ul>
  </main>`;
}
```

- [ ] **Step 2: 削除と取り消しを実装する**

```ts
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
```

```css
.cal { display:grid; grid-template-columns:repeat(7,1fr); gap:4px; margin-top:12px; }
.cal-cell { display:flex; flex-direction:column; align-items:center; justify-content:center;
  aspect-ratio:1; border-radius:var(--r); text-decoration:none;
  border:1px solid var(--edge); background:var(--plate); color:var(--ink); }
.cal-d { font-size:12px; color:var(--dim); }
.cal-v { font-size:10px; color:var(--faint); }
.cal-cell.lv1 { background:color-mix(in srgb, var(--green) 14%, var(--plate)); }
.cal-cell.lv2 { background:color-mix(in srgb, var(--green) 28%, var(--plate)); }
.cal-cell.lv3 { background:color-mix(in srgb, var(--green) 44%, var(--plate)); }
.cal-cell.lv4 { background:color-mix(in srgb, var(--green) 62%, var(--plate)); }
.cal-nav { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px; }
.cal-nav .btn { text-decoration:none; text-align:center; padding:11px; }
.rec-list { list-style:none; padding:0; margin:14px 0 0; }
.rec { display:flex; align-items:center; justify-content:space-between;
  padding:12px 13px; background:var(--plate); border:1px solid var(--edge);
  border-radius:var(--r); margin-bottom:8px; }
.rec-detail { display:block; font-size:12px; color:var(--dim); }
.danger { background:none; border:1px solid var(--red); color:var(--red);
  border-radius:var(--r); padding:0 14px; height:44px; }
#undo { position:fixed; z-index:var(--z-toast);
  left:50%; transform:translateX(-50%);
  bottom:calc(var(--nav-h) + env(safe-area-inset-bottom) + 12px);
  display:flex; align-items:center; gap:14px;
  background:var(--plate-2); border:1px solid var(--edge); border-radius:var(--r);
  padding:8px 8px 8px 16px; font-size:14px; }
#undo button { height:44px; padding:0 14px; background:none; border:none;
  color:var(--blue); font-weight:600; }
```

- [ ] **Step 3: ブラウザで検証する**

Run: `npm run dev`

1. `#/history` で当月のカレンダーが出て、負荷のある日に数値が入っていること
2. 日付をタップすると `#/history/2026-08-03` に遷移し、その日の記録が出ること
3. 記録のない日は「この日は記録なし」と追加ボタンが出ること
4. 削除を押すと確認が出て、削除後に「取り消す」が5秒間表示されること
5. 「取り消す」を押すと**セッションと紐づくセットの両方が復元される**こと
6. DevTools で確認する

```js
// カレンダーのセルが 44px 以上
[...document.querySelectorAll('.cal-cell')].map(e=>e.getBoundingClientRect().height)
// → 375px 幅で 44 以上（7列 gap 4px なので約 45px）

// 色だけに頼っていない（数値が併記されている）
[...document.querySelectorAll('.cal-cell.lv3 .cal-v')].every(e=>e.textContent.trim()!=='')
```

- [ ] **Step 4: コミット**

```bash
git add src/ui/history.ts src/main.ts src/ui/tokens.css
git commit -m "feat: 履歴カレンダーと記録の削除（確認＋5秒間の取り消し）"
```

---

### Task 19: 週次レビュー

**Files:**
- Create: `src/ui/week.ts`
- Modify: `src/main.ts`, `src/ui/tokens.css`

**Interfaces:**
- Consumes: `computeMetrics`（Task 10）、`volumeByCategory`/`lowerBodyVolume`/`CATEGORIES`（Task 7）、`addDays`/`eachDay`（Task 2）
- Produces: `renderWeek(store: Store, today: ISODate): string`

- [ ] **Step 1: 画面を書く**

`src/ui/week.ts`:

```ts
import type { ExerciseCategory, ISODate, Store } from '../core/types';
import { computeMetrics } from '../core/metrics';
import { addDays } from '../core/dates';
import { CATEGORIES, volumeByCategory } from '../core/volume';

const CAT_LABELS: Record<ExerciseCategory, string> = {
  quad: '大腿四頭筋', hamstring: 'ハムストリング', glute: '臀部', calf: '下腿',
  upper_push: '上肢プッシュ', upper_pull: '上肢プル', core: '体幹',
  full: '全身', other: 'その他',
};

const BASKET_TYPES = new Set(['game', 'basketball', 'skill']);

export function renderWeek(store: Store, today: ISODate): string {
  const all = computeMetrics(store, today);
  if (all.length < 7) {
    return `<main class="screen">
      <h1 class="label">週次レビュー</h1>
      <div class="empty">
        <p class="empty-title">まだ1週間分のデータがありません</p>
        <p class="hint">あと${7 - all.length}日分の記録で週次の集計が出ます。</p>
      </div>
    </main>`;
  }

  const week = all.slice(-7);
  const prev = all.slice(-14, -7);
  const total = week.reduce((a, d) => a + d.load, 0);
  const prevTotal = prev.reduce((a, d) => a + d.load, 0);
  const last = week.at(-1)!;

  const from = week[0]!.date;
  const inWeek = store.sessions.filter((s) => s.date >= from && s.date <= today);
  const k = store.settings.typeCoefficients;
  const basket = inWeek.filter((s) => BASKET_TYPES.has(s.type))
    .reduce((a, s) => a + (s.rpe ?? 0) * s.durationMin * k[s.type], 0);
  const lift = total - basket;
  const basketPct = total > 0 ? Math.round((basket / total) * 100) : 0;

  const weekSessionIds = new Set(inWeek.map((s) => s.id));
  const weekSets = store.liftSets.filter((s) => weekSessionIds.has(s.sessionId));
  const byCat = volumeByCategory(weekSets, store.exercises);

  const prevFrom = prev[0]?.date ?? from;
  const prevIds = new Set(store.sessions
    .filter((s) => s.date >= prevFrom && s.date < from).map((s) => s.id));
  const prevByCat = volumeByCategory(
    store.liftSets.filter((s) => prevIds.has(s.sessionId)), store.exercises);

  const maxVl = Math.max(1, ...CATEGORIES.map((c) => byCat[c]));
  const bars = CATEGORIES.filter((c) => byCat[c] > 0 || prevByCat[c] > 0).map((c) => {
    const d = prevByCat[c] > 0 ? Math.round((byCat[c] / prevByCat[c] - 1) * 100) : null;
    return `<div class="vl-row">
      <span class="vl-name">${CAT_LABELS[c]}</span>
      <span class="vl-bar"><i style="width:${(byCat[c] / maxVl * 100).toFixed(1)}%"></i></span>
      <span class="num vl-val">${Math.round(byCat[c]).toLocaleString()}</span>
      <span class="num vl-delta">${d === null ? '' : `${d >= 0 ? '+' : ''}${d}%`}</span>
    </div>`;
  }).join('');

  // 区分の代表値。`??` は `+` より優先度が低いため、必ず括弧で括る。
  const JUMP_REPS = [15, 45, 80, 120];
  const jumps7 = inWeek.reduce(
    (a, s) => a + (s.jumpBand === undefined ? 0 : JUMP_REPS[s.jumpBand]!), 0);

  return `<main class="screen">
    <h1 class="label">週次レビュー</h1>
    <p class="hint">${from.slice(5)} 〜 ${today.slice(5)}</p>

    <div class="readouts standalone">
      <div class="ro"><span class="label">週総負荷</span>
        <span class="val num">${Math.round(total).toLocaleString()}<span class="unit"> AU</span></span>
        ${prevTotal > 0 ? `<span class="delta num">${
          total >= prevTotal ? '+' : ''}${Math.round((total / prevTotal - 1) * 100)}%</span>` : ''}
      </div>
      <div class="ro"><span class="label">Monotony</span>
        <span class="val num">${last.monotony === null ? '—' : last.monotony.toFixed(2)}</span>
        ${last.monotony !== null && last.monotony > 2
          ? '<span class="ro-tag" style="color:var(--yellow)">単調</span>' : ''}
      </div>
      <div class="ro"><span class="label">Strain</span>
        <span class="val num">${last.strain === null ? '—' : Math.round(last.strain).toLocaleString()}</span>
      </div>
    </div>

    <h2 class="label section">バスケ : ウエイト</h2>
    <div class="split" role="img"
      aria-label="週総負荷のうちバスケが${basketPct}パーセント、ウエイトが${100 - basketPct}パーセント">
      <i class="split-a" style="width:${basketPct}%"></i>
      <i class="split-b" style="width:${100 - basketPct}%"></i>
    </div>
    <p class="hint">バスケ ${basketPct}% (${Math.round(basket).toLocaleString()} AU) /
      ウエイト ${100 - basketPct}% (${Math.round(lift).toLocaleString()} AU)</p>

    <h2 class="label section">部位別ボリューム（前週比）</h2>
    ${bars || '<p class="hint">今週のウエイト記録はありません。</p>'}

    <h2 class="label section">ジャンプ回数</h2>
    <p class="hint">7日合計 約${jumps7}回（区分入力からの推定値）。
      粒度が粗いため推奨の判定には使っていません。</p>
  </main>`;
}
```

```css
.readouts.standalone { border:1px solid var(--edge); border-radius:var(--r); }
.section { display:block; margin:26px 0 10px; }
.split { display:flex; height:14px; border-radius:var(--r); overflow:hidden;
  border:1px solid var(--edge); }
.split-a { background:var(--ink); } .split-b { background:var(--bar); }
.vl-row { display:grid; grid-template-columns:88px 1fr 62px 46px;
  align-items:center; gap:8px; margin-bottom:7px; font-size:13px; }
.vl-name { color:var(--dim); }
.vl-bar { height:10px; background:var(--plate-2); border-radius:2px; overflow:hidden; }
.vl-bar i { display:block; height:100%; background:var(--ink); }
.vl-val { text-align:right; }
.vl-delta { text-align:right; font-size:11px; color:var(--dim); }
```

- [ ] **Step 2: ブラウザで検証する**

Run: `npm run dev`

1. 記録7日未満のとき「あと◯日分の記録で」と出ること
2. 28日分のダミーデータで週総負荷・Monotony・Strain が出ること
3. バスケ:ウエイトの帯に `role="img"` と `aria-label` があり、割合が読み上げられること
4. 部位別の横棒に前週比が出ること
5. 375px で `.vl-row` のグリッドが崩れないこと

```js
document.querySelectorAll('.vl-row').forEach(r=>{
  console.log(r.scrollWidth <= r.clientWidth); // すべて true
});
```

- [ ] **Step 3: コミット**

```bash
git add src/ui/week.ts src/main.ts src/ui/tokens.css
git commit -m "feat: 週次レビュー（週総負荷、Monotony/Strain、部位別VL、比率）"
```

---

### Task 20: 設定とデータ入出力

係数を変えたら過去分も再計算される（`daily_metrics` を持たない設計の効果）ことを、ここで実際に確認する。

**Files:**
- Create: `src/ui/settings.ts`
- Modify: `src/main.ts`, `src/ui/tokens.css`

**Interfaces:**
- Consumes: `exportJson`/`importJson`/`exportSessionsCsv`（Task 12）、`saveStore`（Task 11）、`showToast`（Task 14）
- Produces: `renderSettings(store: Store): string`, `bindSettings(root: HTMLElement, store: Store, onChange: () => void): void`

- [ ] **Step 1: 画面を書く**

`src/ui/settings.ts`:

```ts
import type { SessionType, Store } from '../core/types';
import { DEFAULT_SETTINGS } from '../core/types';
import { saveStore } from '../db/store';
import { exportJson, exportSessionsCsv, importJson } from '../db/io';
import { showToast } from './toast';

const TYPE_LABELS: Record<SessionType, string> = {
  game: '実戦・ゲーム', basketball: 'バスケ練習', skill: 'シューティング・スキル練',
  lift_heavy: 'ウエイト（高強度）', lift_volume: 'ウエイト（中〜高レップ）',
  conditioning: 'コンディショニング', recovery: 'リカバリー',
};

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

  return `<main class="screen">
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
      <label class="btn tap" for="import-file">JSON を読み込む</label>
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
```

- [ ] **Step 2: 保存とファイル入出力を実装する**

```ts
function download(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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

  root.querySelector('#export-json')!.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 10);
    download(`${stamp}.baseline.json`, exportJson(store), 'application/json');
  });

  root.querySelector('#export-csv')!.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 10);
    download(`${stamp}-sessions.csv`, exportSessionsCsv(store), 'text/csv');
  });

  root.querySelector<HTMLInputElement>('#import-file')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const result = importJson(await file.text());
    if (!result.ok) { showToast(result.error); return; }
    if (!confirm('現在のデータを読み込んだ内容で置き換えます。よろしいですか。')) return;
    Object.assign(store, result.store);
    saveStore(localStorage, store);
    showToast('データを読み込みました');
    onChange();
  });
}
```

```css
.cfg-row { display:grid; grid-template-columns:1fr 92px; align-items:center;
  gap:10px; margin-bottom:9px; }
.cfg-row input { height:48px; text-align:center; background:var(--plate);
  color:var(--ink); border:1px solid var(--edge); border-radius:var(--r); }
.cfg-actions { display:grid; gap:8px; }
.cfg-actions .btn { text-align:center; }
```

書き出したファイル名は `.baseline.json` で終わるため、`.gitignore` の `*.baseline.json` に一致してリポジトリに入らない。

- [ ] **Step 3: ブラウザで検証する**

Run: `npm run dev`

1. 係数を `basketball: 2.0` に変えて保存し、ダッシュボードに戻ると**過去の日次負荷がすべて2倍になっている**こと
2. 「初期値に戻す」で元の値に戻ること
3. 係数に `0` や `abc` を入れると保存されず、該当欄にフォーカスが移りエラーが読めること
4. JSON を書き出し、`localStorage.clear()` してから読み込むと**元の記録がすべて戻る**こと
5. CSV を書き出し、表計算ソフトで開いて列がずれないこと（カンマを含むメモがあること）
6. 免責文が設定画面に表示されていること

- [ ] **Step 4: コミット**

```bash
git add src/ui/settings.ts src/main.ts src/ui/tokens.css
git commit -m "feat: 設定画面（係数・重みの編集、JSON/CSV 入出力、免責）"
```

---

### Task 21: PWA 化（マニフェスト・Service Worker・書体）

**Files:**
- Create: `public/manifest.webmanifest`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`
- Create: `src/sw.ts`
- Create: `src/ui/fonts.css`
- Create: `public/fonts/`（サブセット化した woff2）
- Modify: `index.html`, `src/main.ts`, `vite.config.ts`

**Interfaces:**
- Consumes: なし
- Produces: なし（アプリ全体の配布形態）

- [ ] **Step 1: マニフェストとアイコンを用意する**

`public/manifest.webmanifest`:

```json
{
  "name": "BASELINE 疲労管理",
  "short_name": "BASELINE",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#0F1417",
  "theme_color": "#0F1417",
  "lang": "ja",
  "icons": [
    { "src": "./icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "./icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "./icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

アイコンは急性線と慢性線の「開き」をそのまま図案にする。`public/icons/icon.svg` を作り、
Node で PNG に変換する（`npm i -D sharp` を使い、`scripts/icons.mjs` で 192/512 を書き出す）。

```js
// scripts/icons.mjs
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/icons/icon.svg');
for (const size of [192, 512]) {
  await sharp(svg).resize(size, size).png()
    .toFile(`public/icons/icon-${size}.png`);
}
```

`index.html` の `<head>` に追記する。

```html
<link rel="manifest" href="./manifest.webmanifest" />
<meta name="theme-color" content="#0F1417" media="(prefers-color-scheme: dark)" />
<meta name="theme-color" content="#E4E8E5" media="(prefers-color-scheme: light)" />
<link rel="apple-touch-icon" href="./icons/icon-192.png" />
```

- [ ] **Step 2: 書体を self-host する**

Google Fonts から IBM Plex Sans Condensed (600,700)、IBM Plex Mono (400,500,600)、
IBM Plex Sans JP (400,500,600) の woff2 を取得し、`public/fonts/` に置く。
日本語は容量が大きいため `unicode-range` で分割された woff2 をそのまま使う。

`src/ui/fonts.css`:

```css
/* 読み込み中に文字が消えないよう swap を指定する */
@font-face {
  font-family:"IBM Plex Sans Condensed"; font-style:normal; font-weight:600 700;
  font-display:swap; src:url("/fonts/plex-cond-var.woff2") format("woff2");
}
@font-face {
  font-family:"IBM Plex Mono"; font-style:normal; font-weight:400 600;
  font-display:swap; src:url("/fonts/plex-mono-var.woff2") format("woff2");
}
@font-face {
  font-family:"IBM Plex Sans JP"; font-style:normal; font-weight:400 600;
  font-display:swap; src:url("/fonts/plex-jp-subset.woff2") format("woff2");
}
```

`tokens.css` の先頭で `@import "./fonts.css";` する。フォールバックには指標の近い
`system-ui` と `Yu Gothic UI` を既に指定済みなので、切り替え時の位置ずれは小さい。

- [ ] **Step 3: Service Worker を書く**

データは localStorage にあるので、SW はアプリシェルのキャッシュだけを担う。

`src/sw.ts`:

```ts
/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope;

const CACHE = 'baseline-shell-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest'])),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

/**
 * 同一オリジンの GET だけを扱う。
 * まずネットワークを試し、失敗したらキャッシュを返す（オフラインでも起動できる）。
 */
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit ?? caches.match('./index.html') as Promise<Response>)),
  );
});
```

`vite.config.ts` に SW を別エントリとしてビルドする設定を足す。

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: { main: 'index.html', sw: 'src/sw.ts' },
      output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  test: { globals: true, environment: 'node' },
});
```

`src/main.ts` の末尾で登録する。

```ts
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 登録に失敗してもアプリ自体は動く。データはローカルにあるため。
    });
  });
}
```

- [ ] **Step 4: 検証する**

Run: `npm run build && npm run preview`

1. DevTools の Application タブで Manifest が読め、インストール可能と表示されること
2. Service Worker が activated になること
3. Network を Offline にして再読み込みしても画面が出ること
4. オフラインのまま朝チェックインを保存でき、オンラインに戻しても値が残ること
5. フォントが self-host されていること

```js
[...document.fonts].map(f => [f.family, f.status])
// → IBM Plex 3種が "loaded"

performance.getEntriesByType('resource')
  .filter(r => r.name.includes('font')).map(r => new URL(r.name).origin)
// → すべて location.origin（外部への通信がない）
```

6. ホーム画面に追加して起動し、下タブがホームバーに隠れないこと（`env(safe-area-inset-bottom)`）

- [ ] **Step 5: コミット**

```bash
git add public/ src/sw.ts src/ui/fonts.css index.html vite.config.ts src/main.ts scripts/
git commit -m "feat: PWA 化（マニフェスト、Service Worker、書体の self-host）"
```

---

### Task 22: GitHub Pages への公開

**Files:**
- Create: `.github/workflows/deploy.yml`
- Create: `README.md`

**Interfaces:**
- Consumes: なし
- Produces: 公開 URL

- [ ] **Step 1: README を書く**

`README.md`:

```markdown
# BASELINE

バスケットボールとウエイトトレーニングの負荷を共通単位で合算し、
急性負荷と慢性負荷の関係から翌日の調整判断を出す個人用の疲労管理アプリ。

## データの置き場所

記録はすべて**閲覧している端末の localStorage** に保存されます。
サーバには送信されず、このリポジトリにも含まれません。
端末をまたぐ移行は、設定画面の JSON 書き出し／読み込みで行います。

## 開発

    npm install
    npm run dev      # 127.0.0.1 で開発サーバを起動
    npm test         # core の計算をテストする
    npm run build

## 免責

ACWR は傷害を予測する指標ではありません。負荷の変化率を見るための指標として扱っています。
本アプリの表示は医療的助言ではありません。
```

- [ ] **Step 2: ワークフローを書く**

`.github/workflows/deploy.yml`:

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

テストが落ちたらデプロイしない。計算が壊れたまま公開されるのを防ぐ。

- [ ] **Step 3: 公開前に確認する**

**push する前に、以下をユーザーに確認してもらう。**

1. リポジトリを**パブリック**で作成してよいか（承認済み。GitHub Pages 無料枠の条件）
2. `git log -p` で**記録データが1件も含まれていない**ことを確認する

```bash
git log --all --name-only --pretty=format: | sort -u
# → *.baseline.json や data/ が含まれていないこと
```

3. コミットの author 名（`reond` / `reondazo@gmail.com`）を公開してよいか

- [ ] **Step 4: 公開してスマホで確認する**

リポジトリを作成して push したあと、リポジトリの Settings → Pages で
Source を「GitHub Actions」に設定する。

1. Actions が成功し、`https://<user>.github.io/fatigue-app/` が開くこと
2. **スマホの実機**で開き、ホーム画面に追加して起動すること
3. 機内モードにしても起動して入力できること
4. 朝チェックインを1件入れ、翌日も残っていること

- [ ] **Step 5: コミット**

```bash
git add .github/ README.md
git commit -m "chore: GitHub Pages への自動デプロイ"
```

---

## 自己レビュー

**1. 仕様書の網羅**

| 仕様書の項 | 対応するタスク |
|---|---|
| §4 アーキテクチャ | Task 1, 14 |
| §5 データモデル・種目プリセット | Task 1, 11 |
| §6.1 日次負荷 | Task 4 |
| §6.2 EWMA / ACWR | Task 5, 10 |
| §6.3 Monotony / Strain | Task 6 |
| §6.4 Zスコア・レディネス | Task 3, 8, 10 |
| §6.5 ウエイト指標 | Task 7 |
| §6.6 ジャンプ回数 | Task 16（入力）, 19（表示のみ） |
| §6.7 推奨文 | Task 9 |
| §7.1 トークン・書体 | Task 14, 21 |
| §7.2 署名要素 | Task 13, 17 |
| §7.3 画面構成・URL・z-index | Task 14, 15, 16, 17, 18, 19, 20 |
| §7.4 動きと配慮 | Task 14（reduced-motion）、各 UI タスクの検証手順 |
| §7.5 入力・保存・空状態・削除 | Task 15, 16, 17, 18, 20 |
| §8 非機能（オフライン・バックアップ・免責） | Task 12, 20, 21 |
| §9 テスト方針 | Task 2〜13 |
| FR-01〜08 | Task 15, 16, 11, 17, 13, 21, 12 |

未対応の仕様項目はない。CMJ は §11 で MVP 対象外だが、`jumpTests` の型と
`cmjDeviationPct` は Task 1・10 で実装済みなので、記録画面を足すだけで有効になる。

**2. 発見した誤りと修正（本文に反映済み）**

計画を書き終えてから2箇所の誤りを見つけ、該当タスクの記述を直した。

- Task 19 の `jumps7` を `a + [15,45,80,120][s.jumpBand ?? -1] ?? 0` と書いていた。
  `+` は `??` より優先度が高いため `(a + undefined) ?? 0` と解釈され、
  ジャンプ区分が未入力のセッションが1件でもあると合計が NaN になる。
  代表値を定数に切り出し、括弧で括る形に修正した
- Task 18 の月末日の算出が `addDays(first, 32).slice(0,7) + '-01'` という
  読み解きにくい形だった。`lastDayOfMonth()` として切り出し、12月から翌年1月への
  繰り上がりを明示した

**3. 型と名前の一貫性**

- `DayMetric` は Task 10 で定義し、Task 13・17・18・19 で同じ形のまま使っている
- `Store` は Task 1 で定義し、`loadStore`/`saveStore`/`importJson` すべてが同じ型を返す
- `acwrBand` は Task 5 で定義し、Task 13・17 が使う。戻り値の `color` は
  トークン名（`blue`/`green`/`yellow`/`red`）と一致するので `var(--${b.color})` で参照できる
- `readinessStatus` の `color` も同様に `green`/`yellow`/`orange`/`red` でトークン名と一致する
- `showToast` は Task 14 で定義し、Task 15・16・18・20 が使う

---

## 実行方法

この計画は2通りで実行できる。

**1. サブエージェント方式（推奨）** — タスクごとに新しいエージェントを立て、タスク間で私がレビューする。1タスクが小さいので手戻りが早く見つかる。

**2. このセッションで直接実行** — チェックポイントを挟みながらまとめて進める。

Task 1〜13 は自動テストで検証できるので機械的に進む。Task 14 以降は実機とブラウザでの確認が要るため、途中で実際に触ってもらう場面が出る。
