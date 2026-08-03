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
