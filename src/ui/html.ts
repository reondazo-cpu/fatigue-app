/**
 * テンプレートリテラルで組み立てた HTML に値を差し込むときのエスケープ。
 *
 * 属性値の内側にも要素の内側にも同じ関数で入れられるよう、`&` `<` `"` の
 * 3つを実体参照にする。`>` は開始タグが `<` の時点で成立しないので必須では
 * ないが、`<` を潰しているのでそもそもタグにならない。
 *
 * chart.ts（SVG の aria-label）と session.ts（<option> の種目名）の両方から
 * 使う。同じ処理を2箇所に持たないためにここに置く。
 */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}
