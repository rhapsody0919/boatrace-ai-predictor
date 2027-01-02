// 会場ページの SSR（docs/adr/0126）の、画面にも関数にも依らない決まり: 点ける会場の読み方と、サーバーから画面へ渡す種

const VENUE_CODE = /^([1-9]|1\d|2[0-4])$/;

/**
 * 環境変数 VENUE_SSR_CODES（会場の番号をカンマで並べる）。未設定・空は全部切。
 * 1つでも読めなければ全部切にし、invalid を立てる（呼び手がログに出す）。`all` は無い
 */
export function parseVenueSsrCodes(value) {
  const text = String(value ?? "").trim();
  if (text === "") return { codes: new Set(), invalid: false };
  const parts = text.split(",").map((part) => part.trim());
  const invalid = !parts.every((part) => VENUE_CODE.test(part));
  return { codes: new Set(invalid ? [] : parts.map(Number)), invalid };
}

// script の中の字として安全にする: `</script>` で閉じさせない。U+2028・U+2029 も字のまま置かない
const escapeForScript = (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;

/**
 * 種を `<script type="application/json">` の中身にする。
 * @param {{date: string, venueCode: number, queries: Array<[unknown[], unknown]>}} seed 日付・会場と、[控えの鍵, 値] の並び
 */
export const serializeVenueSeed = (seed) => JSON.stringify(seed).replace(/[<\u2028\u2029]/g, escapeForScript);

/** 種の字を読む。無い・壊れた・形が違うは null（画面は種なしで今までどおり描く） */
export function readVenueSeed(text) {
  if (!text) return null;
  let seed;
  try {
    seed = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  const ok = typeof seed?.date === "string" && Number.isInteger(seed?.venueCode) && Array.isArray(seed?.queries);
  return ok ? seed : null;
}

/**
 * HTML をそのまま引き継いで（hydrate して）よいか。端末の日付か、開いた会場が HTML と違えば描き直す
 * （0時またぎ・会場の移動。CDN の前の日の HTML）
 */
export const canHydrateVenue = (seed, { pathname, today }) => seed !== null && seed.date === today && pathname === `/venue/${seed.venueCode}`;
