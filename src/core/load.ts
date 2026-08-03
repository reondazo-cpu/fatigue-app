import type { ISODate, Session, SessionType } from './types';
import { eachDay } from './dates';

/**
 * 補正セッション負荷 = k × RPE × 時間(分)。
 * RPE 未入力のセッションは時間が入っていても負荷を算出できないため 0 とする。
 */
export function sessionLoad(s: Session, k: Record<SessionType, number>): number {
  if (s.rpe === null) return 0;
  return k[s.type] * s.rpe * s.durationMin;
}

/**
 * 期間内の全日について日次負荷を返す。
 * セッションのない日を欠測にすると EWMA と Monotony が壊れるため、必ず 0 の日として含める。
 */
export function dailyLoadSeries(
  sessions: Session[],
  from: ISODate,
  to: ISODate,
  k: Record<SessionType, number>,
): { date: ISODate; load: number }[] {
  const byDate = new Map<ISODate, number>();
  for (const s of sessions) {
    byDate.set(s.date, (byDate.get(s.date) ?? 0) + sessionLoad(s, k));
  }
  return eachDay(from, to).map((date) => ({ date, load: byDate.get(date) ?? 0 }));
}
