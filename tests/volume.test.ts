import { describe, it, expect } from 'vitest';
import {
  CATEGORIES, CATEGORY_LABELS, volumeLoad, estimated1RM, volumeByCategory, lowerBodyVolume,
} from '../src/core/volume';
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

  it('CATEGORIES の9キーを常にすべて持つ（欠けると lowerBodyVolume が NaN になる）', () => {
    // lowerBodyVolume は byCat.quad + ... と直接足すため、キーが1つでも
    // 欠けると undefined を足して NaN になり、metrics.ts の lowerVl7d と
    // 56日ベースライン、そこから出る助言まで丸ごと壊れる。
    // ここが CATEGORIES の欠落を検知する唯一の防壁。
    const expected = [
      'quad', 'hamstring', 'glute', 'calf',
      'upper_push', 'upper_pull', 'core', 'full', 'other',
    ];
    expect([...CATEGORIES].sort()).toEqual([...expected].sort());

    for (const sets of [[], [set('sq', 100, 5)], [set('unknown', 10, 10)]]) {
      const out = volumeByCategory(sets, exercises);
      expect(Object.keys(out).sort()).toEqual([...expected].sort());
      for (const c of expected) {
        expect(Number.isFinite(out[c as keyof typeof out])).toBe(true);
      }
      expect(Number.isFinite(lowerBodyVolume(out))).toBe(true);
    }
  });

  it('セットが空なら全カテゴリが 0', () => {
    const out = volumeByCategory([], exercises);
    expect(out).toEqual({
      quad: 0, hamstring: 0, glute: 0, calf: 0,
      upper_push: 0, upper_pull: 0, core: 0, full: 0, other: 0,
    });
    expect(lowerBodyVolume(out)).toBe(0);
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

describe('CATEGORY_LABELS', () => {
  it('CATEGORIES の9件すべてに日本語ラベルを持つ', () => {
    expect(Object.keys(CATEGORY_LABELS).sort()).toEqual([...CATEGORIES].sort());
  });

  it('代表的なカテゴリの文言が正しい', () => {
    expect(CATEGORY_LABELS.quad).toBe('大腿四頭筋');
    expect(CATEGORY_LABELS.other).toBe('その他');
  });
});
