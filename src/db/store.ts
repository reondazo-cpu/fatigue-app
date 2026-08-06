import { DEFAULT_SETTINGS } from '../core/types';
import type {
  Checkin, Exercise, ExerciseCategory, ISODate, JumpTest, LiftSet, Override,
  ReadinessWeights, Score7, Session, SessionType, Settings, Store,
} from '../core/types';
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

/**
 * normalizeStore が配列ごとに何件のレコードを捨てたかの集計。
 * 呼び出し側が自前のオブジェクトを第2引数として渡すと、normalizeStore が
 * その場でフィールドをインクリメントする（戻り値の Store の型は変えずに
 * 件数を取り出せるようにするため）。
 */
export type DropCounts = {
  exercises: number;
  checkins: number;
  sessions: number;
  liftSets: number;
  jumpTests: number;
  overrides: number;
};

export function emptyDropCounts(): DropCounts {
  return { exercises: 0, checkins: 0, sessions: 0, liftSets: 0, jumpTests: 0, overrides: 0 };
}

// ---- 共通の型ガード ----
// これらはすべて「宣言された型と実行時の形が一致しているか」だけを見る。
// フィールドごとの意味的な妥当性（例えば heightCm が現実的な範囲か）までは検証しない。

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * ISODate として妥当か判定する。"YYYY-MM-DD" の形式であることに加え、
 * 実在する日付であることも確認する。Date.UTC は月日のオーバーフローを
 * 黙って繰り上げてしまう（例: 2026-02-30 → 2026-03-02）ため、
 * 一度 Date に変換してから年月日を読み戻し、入力と一致するかで確認する。
 *
 * URL ハッシュ由来の未検証文字列を検証する ui/history.ts の isValidDay も
 * 同じ判定を必要とするため export する（同一ロジックを2箇所に持たない）。
 */
export function isValidISODate(v: unknown): v is ISODate {
  if (typeof v !== 'string') return false;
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

/** Score7（1〜7の整数）の範囲外を丸めてクランプする。型として捨てる対象ではない。 */
function clampScore7(v: number): Score7 {
  const r = Math.round(v);
  return Math.min(7, Math.max(1, r)) as Score7;
}

const EXERCISE_CATEGORIES: ReadonlySet<string> = new Set<ExerciseCategory>([
  'quad', 'hamstring', 'glute', 'calf',
  'upper_push', 'upper_pull', 'core', 'full', 'other',
]);

const JUMP_TEST_TYPES: ReadonlySet<string> = new Set(['cmj', 'sj', 'approach']);

// ---- レコード単位の検証 ----
// 各 sanitizeX は「配列の要素のうち、宣言された型の形を満たすものだけ」を残す。
// 満たさない要素は drops をインクリメントして丸ごと捨てる。
// 例外は Session.rpe（number | null が正しい型なので、非数値は null に矯正して残す）と
// Checkin の4スコア（Score7 が正しい型なので、範囲外は 1〜7 にクランプして残す）。

function sanitizeExercises(v: unknown[], drops: DropCounts): Exercise[] {
  const out: Exercise[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) { drops.exercises++; continue; }
    if (typeof raw.id !== 'string') { drops.exercises++; continue; }
    if (typeof raw.name !== 'string') { drops.exercises++; continue; }
    if (typeof raw.category !== 'string' || !EXERCISE_CATEGORIES.has(raw.category)) {
      drops.exercises++; continue;
    }
    if (typeof raw.isArchived !== 'boolean') { drops.exercises++; continue; }
    out.push({
      id: raw.id, name: raw.name,
      category: raw.category as ExerciseCategory, isArchived: raw.isArchived,
    });
  }
  return out;
}

function sanitizeCheckins(v: unknown, drops: DropCounts): Checkin[] {
  if (!Array.isArray(v)) return [];
  const out: Checkin[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) { drops.checkins++; continue; }
    if (typeof raw.id !== 'string') { drops.checkins++; continue; }
    if (!isValidISODate(raw.date)) { drops.checkins++; continue; }
    // 4スコアと sleepHours は「有限数であること」がまず必須。ここを満たさない
    // （文字列・null・NaN 等）レコードは hooperIndex / readinessScore を NaN に
    // 汚染するため丸ごと捨てる。有限数でありさえすれば、範囲外は下で clamp する。
    if (
      !isFiniteNumber(raw.sleepQuality) || !isFiniteNumber(raw.stress) ||
      !isFiniteNumber(raw.soreness) || !isFiniteNumber(raw.fatigue) ||
      !isFiniteNumber(raw.sleepHours)
    ) { drops.checkins++; continue; }
    if (typeof raw.createdAt !== 'string') { drops.checkins++; continue; }

    const c: Checkin = {
      id: raw.id,
      date: raw.date,
      sleepQuality: clampScore7(raw.sleepQuality),
      stress: clampScore7(raw.stress),
      soreness: clampScore7(raw.soreness),
      fatigue: clampScore7(raw.fatigue),
      sleepHours: raw.sleepHours,
      createdAt: raw.createdAt,
    };
    if (typeof raw.note === 'string') c.note = raw.note;
    out.push(c);
  }
  return out;
}

function sanitizeSessions(v: unknown, drops: DropCounts): Session[] {
  if (!Array.isArray(v)) return [];
  const out: Session[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) { drops.sessions++; continue; }
    if (typeof raw.id !== 'string') { drops.sessions++; continue; }
    if (!isValidISODate(raw.date)) { drops.sessions++; continue; }
    // Session.type は既知の値かどうかをここでは検証しない。未知の種別でも
    // 記録そのものは残し、load.ts 側の係数 1.0 フォールバックに委ねる方針
    // （前周のレビュー裁定）。
    if (typeof raw.type !== 'string') { drops.sessions++; continue; }
    if (!isFiniteNumber(raw.durationMin)) { drops.sessions++; continue; }

    const s: Session = {
      id: raw.id,
      date: raw.date,
      type: raw.type as SessionType,
      durationMin: raw.durationMin,
      // rpe は number | null が正しい型。RPE 未入力は正当な状態であり、
      // sessionLoad も rpe === null を 0 として扱うため、非数値は捨てずに
      // null へ矯正する。
      rpe: isFiniteNumber(raw.rpe) ? raw.rpe : null,
    };
    if (typeof raw.startedAt === 'string') s.startedAt = raw.startedAt;
    if (typeof raw.rpeRecordedAt === 'string') s.rpeRecordedAt = raw.rpeRecordedAt;
    if (raw.jumpBand === 0 || raw.jumpBand === 1 || raw.jumpBand === 2 || raw.jumpBand === 3) {
      s.jumpBand = raw.jumpBand;
    }
    if (raw.contactLevel === 0 || raw.contactLevel === 1 || raw.contactLevel === 2) {
      s.contactLevel = raw.contactLevel;
    }
    if (typeof raw.note === 'string') s.note = raw.note;
    out.push(s);
  }
  return out;
}

function sanitizeLiftSets(v: unknown, drops: DropCounts): LiftSet[] {
  if (!Array.isArray(v)) return [];
  const out: LiftSet[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) { drops.liftSets++; continue; }
    if (typeof raw.id !== 'string') { drops.liftSets++; continue; }
    if (typeof raw.sessionId !== 'string') { drops.liftSets++; continue; }
    if (typeof raw.exerciseId !== 'string') { drops.liftSets++; continue; }
    if (!isFiniteNumber(raw.setIndex)) { drops.liftSets++; continue; }
    if (!isFiniteNumber(raw.weightKg)) { drops.liftSets++; continue; }
    if (!isFiniteNumber(raw.reps)) { drops.liftSets++; continue; }

    const l: LiftSet = {
      id: raw.id, sessionId: raw.sessionId, exerciseId: raw.exerciseId,
      setIndex: raw.setIndex, weightKg: raw.weightKg, reps: raw.reps,
    };
    if (isFiniteNumber(raw.rir)) l.rir = raw.rir;
    out.push(l);
  }
  return out;
}

function sanitizeJumpTests(v: unknown, drops: DropCounts): JumpTest[] {
  if (!Array.isArray(v)) return [];
  const out: JumpTest[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) { drops.jumpTests++; continue; }
    if (typeof raw.id !== 'string') { drops.jumpTests++; continue; }
    // date が妥当な ISODate でないレコードは捨てる。日付がなければ時系列に
    // 置けず、diffDays が undefined.split(...) で例外を投げる原因になる
    // （metrics.ts の cmjDeviationPct / computeMetrics）。
    if (!isValidISODate(raw.date)) { drops.jumpTests++; continue; }
    if (typeof raw.type !== 'string' || !JUMP_TEST_TYPES.has(raw.type)) {
      drops.jumpTests++; continue;
    }
    if (!isFiniteNumber(raw.heightCm)) { drops.jumpTests++; continue; }

    const j: JumpTest = {
      id: raw.id, date: raw.date, type: raw.type as JumpTest['type'], heightCm: raw.heightCm,
    };
    if (typeof raw.condition === 'string') j.condition = raw.condition;
    out.push(j);
  }
  return out;
}

function sanitizeOverrides(v: unknown, drops: DropCounts): Override[] {
  if (!Array.isArray(v)) return [];
  const out: Override[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) { drops.overrides++; continue; }
    if (typeof raw.id !== 'string') { drops.overrides++; continue; }
    if (!isValidISODate(raw.date)) { drops.overrides++; continue; }
    if (typeof raw.adviceKey !== 'string') { drops.overrides++; continue; }
    if (typeof raw.followed !== 'boolean') { drops.overrides++; continue; }
    out.push({ id: raw.id, date: raw.date, adviceKey: raw.adviceKey, followed: raw.followed });
  }
  return out;
}

/**
 * 未検証の値を安全な Store へ正規化する。壊れた／型の合わない値が入っていても
 * 例外を投げず、レコード単位で検証する。
 *
 * 不変条件: 戻り値の Store は、core/types.ts で宣言された型と実行時の形が
 * 一致している。配列の要素は「型を満たすものだけ」を残し、満たさない要素は
 * 丸ごと捨てる（フィールド単位で穴を塞ぐことはしない）。例外は明示的に
 * 型が緩い／記録の中心となるフィールド（Session.rpe, Checkin の4スコア）のみ。
 *
 * ストア全体としてどうしても使い物にならない場合（object でない、
 * version が 1 でない等）のみ null を返す。
 *
 * drops を渡すと、配列ごとに何件のレコードを捨てたかをその場に書き込む
 * （呼び出し側の既存シグネチャを変えずに件数を取り出せるようにするため）。
 */
export function normalizeStore(input: unknown, drops: DropCounts = emptyDropCounts()): Store | null {
  if (!isRecord(input)) return null;

  const p = input as Partial<Store> & Record<string, unknown>;
  if (p.version !== 1) return null;

  const exercises = Array.isArray(p.exercises)
    ? sanitizeExercises(p.exercises, drops)
    : PRESET_EXERCISES.map((e) => ({ ...e, id: newId() }));

  const checkins = sanitizeCheckins(p.checkins, drops);
  const sessions = sanitizeSessions(p.sessions, drops);
  const liftSets = sanitizeLiftSets(p.liftSets, drops);
  const jumpTests = sanitizeJumpTests(p.jumpTests, drops);
  const overrides = sanitizeOverrides(p.overrides, drops);

  const rawSettings =
    typeof p.settings === 'object' && p.settings !== null
      ? (p.settings as Partial<Settings> & Record<string, unknown>)
      : {};

  const typeCoefficients = { ...DEFAULT_SETTINGS.typeCoefficients };
  const rawTypeCoefficients =
    typeof rawSettings.typeCoefficients === 'object' && rawSettings.typeCoefficients !== null
      ? (rawSettings.typeCoefficients as Record<string, unknown>)
      : {};
  for (const key of Object.keys(typeCoefficients) as SessionType[]) {
    const v = rawTypeCoefficients[key];
    if (typeof v === 'number' && Number.isFinite(v)) typeCoefficients[key] = v;
  }

  const readinessWeights = { ...DEFAULT_SETTINGS.readinessWeights };
  const rawReadinessWeights =
    typeof rawSettings.readinessWeights === 'object' && rawSettings.readinessWeights !== null
      ? (rawSettings.readinessWeights as Record<string, unknown>)
      : {};
  for (const key of Object.keys(readinessWeights) as (keyof ReadinessWeights)[]) {
    const v = rawReadinessWeights[key];
    if (typeof v === 'number' && Number.isFinite(v)) readinessWeights[key] = v;
  }

  // notifyMorning/seasonPhase は値が文字列でなければキー自体を付けない
  // （`{ key: undefined }` と「キーがない」は toEqual では区別されないが
  // toStrictEqual や JSON 往復では区別される。emptyStore() 由来の Settings は
  // これらのキーを持たないため、揃えないと往復性が崩れる）。
  const settings: Settings = { typeCoefficients, readinessWeights };
  if (typeof rawSettings.notifyMorning === 'string') settings.notifyMorning = rawSettings.notifyMorning;
  if (typeof rawSettings.seasonPhase === 'string') settings.seasonPhase = rawSettings.seasonPhase;

  return {
    version: 1,
    exercises,
    checkins,
    sessions,
    liftSets,
    jumpTests,
    overrides,
    settings,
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

  return normalizeStore(parsed) ?? emptyStore();
}

export type SaveResult = { ok: true } | { ok: false; error: string };

/**
 * 保存失敗を画面に必ず届けるためのモジュールレベルの配線。
 * saveStore の呼び出し元は8箇所あり、そのすべてが戻り値を毎回チェックする
 * とは限らない。ハンドラを1箇所（main.ts）で登録しておけば、戻り値を
 * 無視している既存・将来の呼び出しでも失敗がトーストなどで通知される。
 */
let saveErrorHandler: ((message: string) => void) | null = null;

export function setSaveErrorHandler(fn: ((message: string) => void) | null): void {
  saveErrorHandler = fn;
}

/**
 * setItem が投げるエラーのうち、保存容量超過に起因するものかを判定する。
 * ブラウザ実装によって形が異なる（DOMException の name が
 * "QuotaExceededError" のことも Firefox の古い実装で
 * "NS_ERROR_DOM_QUOTA_REACHED" のこともある、code が 22 や 1014 のことも
 * ある）ため、name と code の両方を見る。DOMException である必要はなく、
 * 同じ形（name/code プロパティ）を持つオブジェクトであれば判定できるように
 * isRecord で緩く受ける（テスト用のスタブ実装も判定できるようにするため）。
 */
function isQuotaExceeded(e: unknown): boolean {
  if (!isRecord(e)) return false;
  const name = e.name;
  const code = e.code;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

/**
 * localStorage への保存を試みる。このアプリは localStorage が唯一の
 * 保存先であるため、失敗（容量超過、プライベートブラウジングでの拒否等）
 * を呼び出し元へ例外として投げるのではなく、SaveResult として返す。
 * 例外のまま投げると、呼び出し元が try/catch していない限り「保存できて
 * いないのに気づけない」まま処理が続いてしまい、記録が失われる。
 */
export function saveStore(storage: Storage, s: Store): SaveResult {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(s));
    return { ok: true };
  } catch (e: unknown) {
    const error = isQuotaExceeded(e)
      ? '保存容量がいっぱいです。設定画面から古いデータを書き出して整理してください。'
      : '保存に失敗しました。しばらくしてからもう一度お試しください。';
    if (saveErrorHandler) {
      try {
        saveErrorHandler(error);
      } catch {
        // ハンドラ自体が例外を投げても saveStore を落とさない。
      }
    }
    return { ok: false, error };
  }
}
