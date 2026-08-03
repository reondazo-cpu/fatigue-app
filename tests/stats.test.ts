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
