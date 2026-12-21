/**
 * 毎朝の /today の X 投稿の本文の検査（docs/design/morning-post-rebuild/plan.md §5）。本文は scripts/lib/pure/morningPost.js が組む。
 * pure の根からは X の長さの数え方（twitter-text）と v3 の禁止表現の表を読めないので、ここに置く。返り値は問題の名の配列（空なら合格）
 */
import { xPostValid } from "./sns/xLength.js";
import { V3_BANNED_PHRASES } from "./snsTodayDigestV3Base.js";
import { MORNING_DISCLAIMER } from "./pure/morningPost.js";

/** 行頭の番号（「1.」「1）」「①」等）。オーナーの決定で行に番号を付けない */
const NUMBERED_LINE = /^\s*(\d+\s*[.．、)）:：]|[①-⑳])/m;

export function checkMorningPost(text, { url }) {
  const problems = [];
  if (!xPostValid(text, { long: true })) problems.push("weighted_text_invalid");
  if (V3_BANNED_PHRASES.test(text)) problems.push("banned_phrase");
  if (NUMBERED_LINE.test(text)) problems.push("numbered_line");
  if (!text.includes(MORNING_DISCLAIMER)) problems.push("no_disclaimer");
  if (!url || !text.includes(url)) problems.push("no_link");
  if (/undefined|null|NaN/.test(text)) problems.push("missing_value");
  return problems;
}
