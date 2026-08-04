import type { Session, Store } from '../core/types';
import { normalizeStore } from './store';

export function exportJson(s: Store): string {
  return JSON.stringify(s, null, 2);
}

export function importJson(
  text: string,
): { ok: true; store: Store } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'ファイルを読み取れません。JSON として壊れています。' };
  }

  const store = normalizeStore(parsed);
  if (!store) {
    return { ok: false, error: 'BASELINE のエクスポートファイルではありません。' };
  }

  return { ok: true, store };
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // 数式インジェクション対策: Excel 等が数式として解釈する先頭文字をエスケープする。
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportSessionsCsv(store: Store): string {
  const header = 'date,type,duration_min,rpe,jump_band,contact_level,note';
  const rows = [...store.sessions]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((s: Session) => [
      s.date, s.type, s.durationMin, s.rpe,
      s.jumpBand, s.contactLevel, s.note,
    ].map(csvCell).join(','));
  // 先頭に UTF-8 BOM を付ける。付けないと Windows の Excel で日本語が文字化けする。
  return '﻿' + [header, ...rows].join('\n') + '\n';
}
