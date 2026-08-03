import { DEFAULT_SETTINGS } from '../core/types';
import type { Store } from '../core/types';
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
