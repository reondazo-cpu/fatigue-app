export type Advice = {
  key: string;
  message: string;
  severity: 'high' | 'mid' | 'low';
};

export type AdviceInput = {
  cmjDeviationPct: number | null;  // ベースライン比の変化率(%)。-10 は 10% 低下
  readiness: number | null;
  acwr: number | null;
  monotony: number | null;
  soreness: number | null;         // Hooper の筋肉痛 1-7
  lowerVl7d: number | null;
  lowerVlBaseline: number | null;
};

/** 優先度順。条件に合う最初の2件を返す。 */
const RULES: { key: string; severity: Advice['severity']; test: (i: AdviceInput) => boolean; message: string }[] = [
  {
    key: 'cmj_drop', severity: 'high',
    test: (i) => i.cmjDeviationPct !== null && i.cmjDeviationPct <= -10,
    message: '神経筋疲労のサインが出ています。高強度は避け、48時間の回復を優先してください。',
  },
  {
    key: 'readiness_very_low', severity: 'high',
    test: (i) => i.readiness !== null && i.readiness < 35,
    message: '完全休養、またはアクティブリカバリーを推奨します。',
  },
  {
    key: 'acwr_high', severity: 'high',
    test: (i) => i.acwr !== null && i.acwr > 1.5,
    message: '直近の負荷増加が急です。今週の総負荷を先週比10%以内に抑えてください。',
  },
  {
    key: 'monotony_high', severity: 'mid',
    test: (i) => i.monotony !== null && i.monotony > 2.0,
    message: '負荷が単調です。完全休養日を1日確保してください。',
  },
  {
    key: 'soreness_high', severity: 'mid',
    test: (i) => i.soreness !== null && i.soreness >= 6,
    message: '筋肉痛が強く出ています。下肢のボリュームを50%に落とし、ジャンプ系は中止してください。',
  },
  {
    key: 'lower_vl_high', severity: 'mid',
    test: (i) => i.lowerVl7d !== null && i.lowerVlBaseline !== null
      && i.lowerVlBaseline > 0 && i.lowerVl7d > i.lowerVlBaseline * 1.3,
    message: '下肢の週間ボリュームが高水準です。ジャンプ能力の低下に注意してください。',
  },
  {
    key: 'readiness_low', severity: 'mid',
    test: (i) => i.readiness !== null && i.readiness >= 35 && i.readiness < 50,
    message: '強度は維持しつつ、ボリュームを20〜30%削減してください。',
  },
];

const AS_PLANNED: Advice = {
  key: 'as_planned', severity: 'low', message: '予定通り実施可。',
};

export function generateAdvice(input: AdviceInput): Advice[] {
  const hits = RULES
    .filter((r) => r.test(input))
    .map((r) => ({ key: r.key, message: r.message, severity: r.severity }));

  // 「予定通り」は他に何も該当しないときだけ出す。並べると矛盾するため。
  if (hits.length === 0) return [AS_PLANNED];
  return hits.slice(0, 2);
}
