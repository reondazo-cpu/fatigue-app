import type { Exercise } from '../core/types';

/** 初回起動時に登録する種目。空の状態から登録させると初日に離脱するため。 */
export const PRESET_EXERCISES: Omit<Exercise, 'id'>[] = [
  { name: 'バックスクワット', category: 'quad', isArchived: false },
  { name: 'フロントスクワット', category: 'quad', isArchived: false },
  { name: 'レッグプレス', category: 'quad', isArchived: false },
  { name: 'ブルガリアンスクワット', category: 'quad', isArchived: false },
  { name: 'ルーマニアンデッドリフト', category: 'hamstring', isArchived: false },
  { name: 'レッグカール', category: 'hamstring', isArchived: false },
  { name: 'デッドリフト', category: 'glute', isArchived: false },
  { name: 'ヒップスラスト', category: 'glute', isArchived: false },
  { name: 'カーフレイズ', category: 'calf', isArchived: false },
  { name: 'ベンチプレス', category: 'upper_push', isArchived: false },
  { name: 'ショルダープレス', category: 'upper_push', isArchived: false },
  { name: '懸垂', category: 'upper_pull', isArchived: false },
  { name: 'ベントオーバーロウ', category: 'upper_pull', isArchived: false },
  { name: 'プランク', category: 'core', isArchived: false },
  { name: 'パワークリーン', category: 'full', isArchived: false },
];
