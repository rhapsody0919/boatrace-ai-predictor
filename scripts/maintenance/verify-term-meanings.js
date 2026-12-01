#!/usr/bin/env node
/**
 * 「?」の意味の辞書（src/constants/termMeanings.js → locales の termMeanings.*）が、引く語を4言語で持ち、ja の意味は40字まで、引く元の termHints のキーも4言語にあること（plan.md §14、hints-rule-proposal.md §4）
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TERM_MEANING_OF } from "../../src/constants/termMeanings.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LANGS = ["ja", "en", "ko", "zh-TW"];
const MAX_JA = 40;
const errors = [];

for (const lang of LANGS) {
  const json = JSON.parse(readFileSync(path.join(root, `src/locales/${lang}/common.json`), "utf8"));
  for (const [hintKey, word] of Object.entries(TERM_MEANING_OF)) {
    if (typeof json.termHints?.[hintKey] === "undefined") errors.push(`${lang}: termHints.${hintKey} が無い（「?」が出ず意味も出ない）`);
    const m = json.termMeanings?.[word];
    if (!m || typeof m.title !== "string" || typeof m.text !== "string" || !m.title || !m.text) {
      errors.push(`${lang}: termMeanings.${word} に title・text が無い`);
      continue;
    }
    if (lang === "ja" && [...m.text].length > MAX_JA) errors.push(`ja: termMeanings.${word} の意味が${[...m.text].length}字（${MAX_JA}字まで）`);
    if (lang === "ja" && !m.title.endsWith("とは")) errors.push(`ja: termMeanings.${word} の見出しは「〇〇とは」`);
  }
}
if (errors.length > 0) {
  console.error(`verify-term-meanings: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`verify-term-meanings: OK（${Object.keys(TERM_MEANING_OF).length}キー × ${LANGS.length}言語）`);
