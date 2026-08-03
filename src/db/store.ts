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
 * 未検証の値を安全な Store へ正規化する。壊れた／型の合わない値が入っていても
 * 例外を投げず、フィールド単位で既定値に矯正する。ストア全体としてどうしても
 * 使い物にならない場合（object でない、version が 1 でない等）のみ null を返す。
 */
export function normalizeStore(input: unknown): Store | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;

  const p = input as Partial<Store> & Record<string, unknown>;
  if (p.version !== 1) return null;

  const exercises = Array.isArray(p.exercises)
    ? (p.exercises as Store['exercises'])
    : PRESET_EXERCISES.map((e) => ({ ...e, id: crypto.randomUUID() }));

  const checkins = Array.isArray(p.checkins) ? (p.checkins as Store['checkins']) : [];
  const sessions = Array.isArray(p.sessions) ? (p.sessions as Store['sessions']) : [];
  const liftSets = Array.isArray(p.liftSets) ? (p.liftSets as Store['liftSets']) : [];
  const jumpTests = Array.isArray(p.jumpTests) ? (p.jumpTests as Store['jumpTests']) : [];
  const overrides = Array.isArray(p.overrides) ? (p.overrides as Store['overrides']) : [];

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

  const settings: Settings = {
    typeCoefficients,
    readinessWeights,
    notifyMorning: typeof rawSettings.notifyMorning === 'string' ? rawSettings.notifyMorning : undefined,
    seasonPhase: typeof rawSettings.seasonPhase === 'string' ? rawSettings.seasonPhase : undefined,
  };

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
