#!/usr/bin/env node
/**
 * 直前情報の展示の行の「?」（一周・半周ラップ・まわり足）は、ja で意味の段と合わせて160字以内（hints-rule-proposal.md §4）。
 *
 * 意味の段は src/constants/termMeanings.js の TERM_MEANING_OF で引く termMeanings.*.text、本文は termHints.*。
 * 展示タイム（termHints.exhibition）は、括弧の平均の説明を縮めるかをオーナーに聞いている（2026-12-16）ので、ここではまだ見ない。
 */
import fs from "node:fs";
import { TERM_MEANING_OF } from "../../src/constants/termMeanings.js";

const LIMIT = 160;
const KEYS = ["oriLap", "oriHalfLap", "oriTurn"];

const ja = JSON.parse(
  fs.readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8"),
);

const failures = KEYS.flatMap((key) => {
  const hint = ja.termHints?.[key];
  const meaning = ja.termMeanings?.[TERM_MEANING_OF[key]]?.text;
  if (typeof hint !== "string" || typeof meaning !== "string") {
    return [`${key}: termHints か termMeanings の文が無い`];
  }
  const total = [...meaning].length + [...hint].length;
  console.log(`${key}: 意味 ${[...meaning].length} ＋ 本文 ${[...hint].length} ＝ ${total}字`);
  return total > LIMIT ? [`${key}: ${total}字で ${LIMIT}字を超えた`] : [];
});

if (failures.length > 0) {
  console.error(`❌ verify-before-info-hint-length: ${failures.length}件`);
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log(`✅ verify-before-info-hint-length: ${KEYS.length}件とも ${LIMIT}字以内`);
