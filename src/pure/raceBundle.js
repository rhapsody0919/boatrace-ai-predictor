/**
 * レース詳細の読みの束（ADR-0122）の、鍵の形と失敗の判定。画面と束の口の両方が使う。
 * pure の根なので URL・Headers・fetch のグローバルを使わない。
 */

/** 束が同じ読みに何度でも答える区間（目安、根拠なし） */
export const BUNDLE_FRESH_MS = 30 * 1000;

const IN_LIST = /^((?:not\.)?in\.\()([^"()]*)(\))$/;

const decode = (text) => {
  const spaced = text.replaceAll("+", " ");
  try {
    return decodeURIComponent(spaced);
  } catch {
    return spaced; // 壊れた % はそのまま比べる
  }
};

// 1つの引数「名=値」を、符号の違い（%2C と , など）と in.(…) の並びに依らない形にする
const normalizeParam = (param) => {
  const [name, ...rest] = param.split("=");
  const value = decode(rest.join("="));
  const list = value.match(IN_LIST);
  const sorted = list ? `${list[1]}${list[2].split(",").sort().join(",")}${list[3]}` : value;
  return `${encodeURIComponent(decode(name))}=${encodeURIComponent(sorted)}`;
};

/**
 * 読みの鍵。ホスト名を含めず、引数は並べ直す（PostgREST の絞り込みは並びで結果が変わらない）
 * @param {string} method
 * @param {string} url 絶対でもパスでもよい
 * @param {string} [body] POST の RPC の本文
 */
export function bundleKey(method, url, body) {
  const path = url.replace(/^https?:\/\/[^/?#]+/, "");
  const mark = path.indexOf("?");
  const head = mark < 0 ? path : path.slice(0, mark);
  const query = mark < 0 ? "" : path.slice(mark + 1);
  const params = query.split("&").filter(Boolean).map(normalizeParam).sort();
  return `${method.toUpperCase()} ${head}?${params.join("&")} ${body ?? ""}`;
}

/** 応答の形を変える header（single()・件数）が付いた読みは、束から答えない */
export function isPlainRead(accept, prefer) {
  return !accept?.includes("pgrst.object") && !prefer?.includes("count=");
}

const DIRECT_STATUS = new Set([403, 404, 500]);

/**
 * 束の口の結果の分け方（ADR-0122 決定5）。status が無いのは、届かない・画面の時間切れ
 * @param {number|null} status
 * @param {string} [code] 束の口が本文に付ける code
 * @returns {"use"|"direct"|"busy"|"retry"} direct は直に読み、そのタブでは束を取らない。busy はそのレースだけ直に読む。
 *   retry は束を1回だけ取り直し、だめなら失敗の表示
 */
export function classifyBundleStatus(status, code) {
  if (status === 200) return "use";
  // 口が混んでいるだけ（DB は平気）。ほかの 503 は DB が弱っているかもしれないので取り直しの側
  if (status === 503 && code === "BUSY") return "busy";
  return DIRECT_STATUS.has(status) ? "direct" : "retry";
}

/**
 * 束の中の読み1つの分け方
 * @param {number} status 上流の status（時間切れは 504）
 * @returns {"use"|"upstream-failure"|"pass-through"} upstream-failure は直に読み直さず、その区画だけ失敗にする
 */
export function classifyReadStatus(status) {
  if (status >= 200 && status < 300) return "use";
  return status >= 500 ? "upstream-failure" : "pass-through";
}

/** 取り直すまでの間（3〜8秒にばらす。目安、根拠なし）。random は 0 以上 1 未満 */
export function retryDelayMs(random) {
  return 3000 + Math.floor(random * 5000);
}
