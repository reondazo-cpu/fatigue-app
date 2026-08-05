/**
 * RPE（主観的運動強度, 0〜10）の入力 UI。
 *
 * 11個を1列に並べると1個あたり幅が44pxを下回りタップ目標として小さすぎるため、
 * 6＋5の2段組グリッドにして1セルの高さを48pxに固定する。
 */
const RPE_LABELS: Record<number, string> = {
  0: '完全休息', 1: '非常に楽', 2: '楽', 3: '中程度', 4: 'ややきつい',
  5: 'きつい', 6: 'かなりきつい', 7: 'きつい・会話が困難',
  8: '非常にきつい', 9: '限界に近い', 10: '限界',
};

/**
 * name で指定した radio グループとして 0〜10 の RPE セルを描画する。
 * value が null のときはどれも選択されておらず、「未選択」と表示する。
 */
export function renderRpeGrid(name: string, value: number | null): string {
  const cells = Array.from({ length: 11 }, (_, i) => `
    <label class="rpe-cell">
      <input type="radio" name="${name}" value="${i}" ${value === i ? 'checked' : ''} />
      <span class="num">${i}</span>
    </label>`).join('');
  const desc = value === null ? '未選択' : `${value} = ${RPE_LABELS[value]}`;
  return `<fieldset class="rpe">
    <legend>RPE（主観的運動強度）</legend>
    <div class="rpe-grid">${cells}</div>
    <p class="hint" id="${name}-desc" aria-live="polite">${desc}</p>
  </fieldset>`;
}

export { RPE_LABELS };
