#!/usr/bin/env node
/**
 * イン崩れ注意度の節・外枠が絡みやすいレースの節から AI予想タブへ結ぶ1行（HOME_AI_TAB_TIE、2026-12-20）が、
 * 実物の AI予想タブの呼び名「AI予想」を使い、保証・的中・回収の語を含まないことを見る。定数を import して見るだけ。
 */
import { HOME_AI_TAB_TIE } from "../../src/pure/homeAiTabGuide.js";

const fail = (msg) => { console.error(`NG: ${msg}`); process.exitCode = 1; };
const want = { inCaution: "イン崩れ注意度", outer: "外枠アラート" };
for (const [key, word] of Object.entries(want)) {
  const s = HOME_AI_TAB_TIE[key] ?? "";
  if (!s.startsWith("レース詳細の「AI予想」タブでは、")) fail(`${key}: 「レース詳細の「AI予想」タブでは、」で始める`);
  if (!s.includes(word)) fail(`${key}: 「${word}」に触れる`);
  if (/保証|的中|回収|必ず|買い|競艇/.test(s)) fail(`${key}: 書かない語`);
}
const EXACT = {
  inCaution: "レース詳細の「AI予想」タブでは、このイン崩れ注意度を1レースずつ確かめられます。",
  outer: "レース詳細の「AI予想」タブでは、外枠アラートと各艇の着順の見込みを確かめられます。",
};
for (const [key, text] of Object.entries(EXACT)) {
  if (HOME_AI_TAB_TIE[key] !== text) fail(`${key}: 文を固定（実物の AI予想タブの中身と合わせた物。変えるならここも直す）`);
}
if (JSON.stringify(Object.keys(HOME_AI_TAB_TIE)) !== JSON.stringify(["inCaution", "outer"])) fail("キーは inCaution・outer の2つ");
if (!HOME_AI_TAB_TIE.outer.includes("各艇の着順の見込み")) fail("outer: 各艇の着順の見込みに触れる");
if (!Object.isFrozen(HOME_AI_TAB_TIE)) fail("定数は凍結");
if (!process.exitCode) console.log("OK: AI予想タブへ結ぶ1行は「AI予想」タブを指し、禁止の語なし");
