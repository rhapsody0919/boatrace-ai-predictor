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
if (!HOME_AI_TAB_TIE.outer.includes("各艇の着順の見込み")) fail("outer: 各艇の着順の見込みに触れる");
if (!Object.isFrozen(HOME_AI_TAB_TIE)) fail("定数は凍結");
if (!process.exitCode) console.log("OK: AI予想タブへ結ぶ1行は「AI予想」タブを指し、禁止の語なし");
