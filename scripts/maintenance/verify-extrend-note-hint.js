// 守るもの: 展示タイム推移の表の下の注（analysis.exTrend.note）を1文に保ち、ハイライトの意味と会場差の説明は「?」（termHints.exTrendTable）に残すこと。
// 4言語とも、短い注に説明が戻らず、「?」の中身が消えない
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SENTENCE_ENDS = /[。.]/g;
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const d = JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"));
  const note = d.analysis.exTrend.note;
  const hint = d.termHints.exTrendTable;
  assert.equal((note.match(SENTENCE_ENDS) ?? []).length, 1, `${lang}: 表の下の注は1文（説明は「?」へ）: ${note}`);
  assert.ok(typeof hint === "string" && (hint.match(SENTENCE_ENDS) ?? []).length >= 2, `${lang}: 「?」にハイライトの意味と会場差の2文が残っている`);
}
console.log("verify-extrend-note-hint: OK");
