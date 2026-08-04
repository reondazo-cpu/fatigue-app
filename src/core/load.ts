import type { ISODate, Session, SessionType } from './types';
import { eachDay } from './dates';

/**
 * 補正セッション負荷 = k × RPE × 時間(分)。
 * RPE 未入力のセッションは時間が入っていても負荷を算出できないため 0 とする。
 */
export function sessionLoad(s: Session, k: Record<SessionType, number>): number {
  if (s.rpe === null) return 0;
  // sessionLoad は公開関数であり、normalizeStore を経由しない呼び出し
  // （直接構築された Session や、将来別の入力経路が増えた場合）でも
  // 単体で有限数を返せることを保証する。rpe/durationMin が非数値（NaN,
  // Infinity, 文字列が紛れ込んだ場合の unknown as number 等）だと
  // 掛け算の結果が NaN になり、metrics.ts の EWMA 漸化式を通じて
  // 以後すべての日の acute/chronic に伝染するため、ここで弾く。
  if (!Number.isFinite(s.rpe) || !Number.isFinite(s.durationMin)) return 0;
  const coef = k[s.type];
  // 手編集された JSON 等で typeCoefficients に存在しない SessionType が入ると
  // k[s.type] は undefined になり、undefined * rpe * durationMin で NaN になる。
  // NaN は metrics.ts の EWMA 漸化式（acute = load*λ + acute*(1-λ)）を通じて
  // 以後すべての日の acute/chronic に伝播し、`chronic > 0` が常に false になる
  // ことで ACWR とレディネスがエラーも警告もなく永久に null になってしまう。
  // 0 にすると当該セッションの負荷が消えて実際より低く見積もられ、「負荷不足」
  // 側の助言を誤って出しかねないため、中立な倍率 1.0（basketball /
  // lift_volume と同じ）を使い、RPE×時間の寄与をそのまま残す。
  // 未知の種別でも記録を捨てない、という方針。
  const safeCoef = Number.isFinite(coef) ? coef : 1.0;
  return safeCoef * s.rpe * s.durationMin;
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
