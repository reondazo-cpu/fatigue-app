import type { Session, Store } from '../core/types';
import { emptyStore } from './store';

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
  if (typeof parsed !== 'object' || parsed === null || (parsed as Store).version !== 1) {
    return { ok: false, error: 'BASELINE のエクスポートファイルではありません。' };
  }

  const base = emptyStore();
  const p = parsed as Partial<Store>;
  return {
    ok: true,
    store: {
      version: 1,
      exercises: p.exercises ?? base.exercises,
      checkins: p.checkins ?? [],
      sessions: p.sessions ?? [],
      liftSets: p.liftSets ?? [],
      jumpTests: p.jumpTests ?? [],
      overrides: p.overrides ?? [],
      settings: p.settings ?? base.settings,
    },
  };
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportSessionsCsv(store: Store): string {
  const header = 'date,type,duration_min,rpe,jump_band,contact_level,note';
  const rows = [...store.sessions]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s: Session) => [
      s.date, s.type, s.durationMin, s.rpe,
      s.jumpBand, s.contactLevel, s.note,
    ].map(csvCell).join(','));
  return [header, ...rows].join('\n') + '\n';
}
