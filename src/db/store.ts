import { DEFAULT_SETTINGS } from '../core/types';
import type { ReadinessWeights, SessionType, Settings, Store } from '../core/types';
import { PRESET_EXERCISES } from './presets';

export const STORAGE_KEY = 'baseline.v1';

export function emptyStore(): Store {
  return {
    version: 1,
    exercises: PRESET_EXERCISES.map((e) => ({ ...e, id: crypto.randomUUID() })),
    checkins: [], sessions: [], liftSets: [], jumpTests: [], overrides: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

/**
 * 配列の要素のうち「object かつ non-null（かつ配列ではない）」ものだけを残す。
 * 手編集された JSON 等で null や文字列・数値が要素に混ざっていると、
 * volume.ts や metrics.ts でのプロパティアクセス（例: e.id, c.date）が
 * TypeError で落ちる。壊れた要素だけを落とし、正常な要素は残す
 * （配列自体は捨てない）。
 */
function sanitizeArray(v: unknown): Record<string, unknown>[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (x): x is Record<string, unknown> =>
      typeof x === 'object' && x !== null && !Array.isArray(x),
  );
}

/**
 * 未検証の値を安全な Store へ正規化する。壊れた／型の合わない値が入っていても
 * 例外を投げず、フィールド単位で既定値に矯正する。ストア全体としてどうしても
 * 使い物にならない場合（object でない、version が 1 でない等）のみ null を返す。
 */
export function normalizeStore(input: unknown): Store | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;

  const p = input as Partial<Store> & Record<string, unknown>;
  if (p.version !== 1) return null;

  const exercises = Array.isArray(p.exercises)
    ? (sanitizeArray(p.exercises) as Store['exercises'])
    : PRESET_EXERCISES.map((e) => ({ ...e, id: crypto.randomUUID() }));

  const checkins = sanitizeArray(p.checkins) as Store['checkins'];
  const sessions = sanitizeArray(p.sessions) as Store['sessions'];
  const liftSets = sanitizeArray(p.liftSets) as Store['liftSets'];
  const jumpTests = sanitizeArray(p.jumpTests) as Store['jumpTests'];
  const overrides = sanitizeArray(p.overrides) as Store['overrides'];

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

export function saveStore(storage: Storage, s: Store): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(s));
}
