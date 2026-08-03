import type { ISODate } from './types';

const MS_PER_DAY = 86_400_000;

/** ISODate を UTC 正午の Date に変換する。正午にすることで DST の前後でも日付が動かない。 */
function toUtcNoon(d: ISODate): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, day!, 12));
}

function fromUtc(dt: Date): ISODate {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromUtc(new Date(toUtcNoon(d).getTime() + n * MS_PER_DAY));
}

export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((toUtcNoon(to).getTime() - toUtcNoon(from).getTime()) / MS_PER_DAY);
}

export function eachDay(from: ISODate, to: ISODate): ISODate[] {
  const n = diffDays(from, to);
  if (n < 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

/** ローカルの年月日をそのまま文字列にする。UTC 変換を通さない。 */
export function toISODate(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function weekdayJa(d: ISODate): string {
  return WEEKDAYS[toUtcNoon(d).getUTCDay()]!;
}
