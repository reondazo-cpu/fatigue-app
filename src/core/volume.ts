import type { Exercise, ExerciseCategory, LiftSet } from './types';

export const CATEGORIES: ExerciseCategory[] = [
  'quad', 'hamstring', 'glute', 'calf',
  'upper_push', 'upper_pull', 'core', 'full', 'other',
];

export const CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  quad: '大腿四頭筋', hamstring: 'ハムストリング', glute: '臀部', calf: '下腿',
  upper_push: '上肢プッシュ', upper_pull: '上肢プル', core: '体幹',
  full: '全身', other: 'その他',
};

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
