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
