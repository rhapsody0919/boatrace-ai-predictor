#!/usr/bin/env node
/**
 * 英中韓の会場ガイドの「特徴」（facts.character）に、出典の無い1コースの率（% の数字）を書かない（plan.md §14、オーナー 2026-12-07）。
 * 尼崎「60%+」・大村「~63%」は会場ページの実測（大村 61.0%）と合わず、括弧の % を消した。率は会場ページの表が出す。
 */
import { VENUE_GUIDES_EN } from "../../src/data/venueGuidesEn.js";
import { VENUE_GUIDES_KO } from "../../src/data/venueGuidesKo.js";
import { VENUE_GUIDES_ZH_TW } from "../../src/data/venueGuidesZhTw.js";

const PERCENT = /[0-9０-９]+\s*[%％]/;
const bad = [];
for (const [lang, guides] of [
  ["en", VENUE_GUIDES_EN],
  ["ko", VENUE_GUIDES_KO],
  ["zh-TW", VENUE_GUIDES_ZH_TW],
]) {
  if (!Array.isArray(guides) || guides.length === 0) {
    throw new Error(`${lang} の会場ガイドが読めない`);
  }
  for (const v of guides) {
    const character = v.facts?.character ?? "";
    if (PERCENT.test(character)) bad.push(`${lang} ${v.slug}: ${character}`);
  }
}
if (bad.length > 0) {
  console.error(`❌ 会場ガイドの特徴に % の数字がある（${bad.length}件）:\n${bad.join("\n")}`);
  process.exit(1);
}
console.log("✅ 英中韓の会場ガイドの特徴に % の数字は無い");
