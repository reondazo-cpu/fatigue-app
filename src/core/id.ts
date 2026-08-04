/**
 * ID 生成。
 *
 * このアプリの ID は「衝突しなければ十分」であり、予測不可能性
 * （unguessability）は要件ではない。ローカル個人用のトレーニング記録
 * ツールであり、ID を秘匿しなければならない用途（認可トークン等）が
 * ないため、暗号学的な乱数強度は必須ではない。
 *
 * 一方で `crypto.randomUUID()` はセキュアコンテキスト（HTTPS または
 * localhost）でしか使えない。非HTTPSで配信すると、初回起動時に
 * emptyStore() の中で例外が発生し、アプリが一度も起動できなくなる。
 * そのため、利用可能な手段を上から順に試すフォールバックを用意する。
 */
export function newId(): string {
  const hasCrypto = typeof crypto !== 'undefined' && crypto !== null;

  // 1. crypto.randomUUID が関数として存在すればそれを使う（最も望ましい）。
  if (hasCrypto && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  // 2. crypto.getRandomValues は randomUUID より対応環境が広い
  //    （セキュアコンテキストでなくても使えることが多い）ため、これで
  //    UUID v4 相当の文字列を組み立てる。
  if (hasCrypto && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    // UUID v4 のバージョン（4）／バリアント（10xx）ビットを立てる。
    // 添字は Uint8Array(16) の範囲内であることが明らかなので non-null で扱う。
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // 3. crypto グローバル自体が使えない環境向けの最終フォールバック。
  //    Math.random は予測可能だが、上記の理由によりこのアプリでは問題ない。
  return mathRandomId();
}

function mathRandomId(): string {
  const hex = (len: number) => {
    let s = '';
    while (s.length < len) s += Math.floor(Math.random() * 16).toString(16);
    return s.slice(0, len);
  };
  const variant = (8 + Math.floor(Math.random() * 4)).toString(16); // 8, 9, a, b のいずれか
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}
