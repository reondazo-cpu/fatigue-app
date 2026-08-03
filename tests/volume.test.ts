import { describe, it, expect } from 'vitest';
import { volumeLoad, estimated1RM, volumeByCategory, lowerBodyVolume } from '../src/core/volume';
import type { Exercise, LiftSet } from '../src/core/types';

const exercises: Exercise[] = [
  { id: 'sq', name: 'バックスクワット', category: 'quad', isArchived: false },
  { id: 'rdl', name: 'ルーマニアンデッドリフト', category: 'hamstring', isArchived: false },
  { id: 'bp', name: 'ベンチプレス', category: 'upper_push', isArchived: false },
  { id: 'pc', name: 'パワークリーン', category: 'full', isArchived: false },
];

function set(exerciseId: string, weightKg: number, reps: number): LiftSet {
  return { id: crypto.randomUUID(), sessionId: 's1', exerciseId, setIndex: 0, weightKg, reps };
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
