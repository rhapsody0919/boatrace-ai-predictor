#!/usr/bin/env node
/**
 * トップの入口（HomeAiIntro と、ボット向けトップ api/_lib/botPageHtml.js）が /ai-prediction へのリンクを ja だけに同じ文・同じ並びで出すこと（spec §7）。
 *
 * 1. ja のボット向けトップのモデルに入口（href /ai-prediction・アンカー「AI予想の仕組みと成績」）があり、en・zh-TW・ko には無い
 * 2. ja のボット向け HTML の本文に <a href="/ai-prediction"> があり、en には無い（言語の接頭辞は付けない。ja 専用のページ）
 * 3. 入口の文字は画面（HomeAiIntro）と同じ定数 AI_PREDICTION_ENTRY から出る（字は spec のとおりに固定）
 */
import assert from "node:assert/strict";
import { aiIntroHtml } from "../../api/_lib/botPageHtml.js";
import { buildTopModel } from "../../src/utils/botPageModel.js";
import { AI_PREDICTION_ENTRY } from "../../src/pure/aiPredictionPage.js";

import fixture from "../lib/__fixtures__/races-today/races-today-2026-10-11.json" with { type: "json" };

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

// 文言は見ない（キーをそのまま返す t）。並び・リンク・言語の条件だけを見る
const keyT = (key) => key;
const modelOf = async (lang) =>
  buildTopModel(structuredClone(fixture), {
    t: keyT,
    today: "2026-10-11",
    nowHHMM: "12:00",
    lang,
  });

await check("1. ja のモデルだけに入口がある", async () => {
  const ja = await modelOf("ja");
  assert.deepEqual(ja.aiIntro.facts.aiPrediction, {
    href: "/ai-prediction",
    text: "AI予想の仕組みと成績",
    note: "（外れも含む全件を載せています）",
  });
  // 既存の3行（運営・データ・成績）は変えない
  const { facts } = ja.aiIntro;
  assert.deepEqual(facts.operator, { text: "home.aiIntro.operator", link: { text: "home.aiIntro.profileLink", href: "/profile" } });
  assert.equal(facts.data.text, "home.aiIntro.data");
  assert.deepEqual(facts.results, {
    text: "home.aiIntro.results",
    links: [{ text: "home.aiIntro.accuracyLink", href: "/accuracy" }],
    note: "home.aiIntro.hitRacesNote",
  });
  for (const lang of ["en", "zh-TW", "ko"]) {
    assert.equal((await modelOf(lang)).aiIntro.facts.aiPrediction, null, lang);
  }
});

await check("2. ボット向け HTML のリンクは ja だけ、接頭辞なし", async () => {
  const ja = aiIntroHtml((await modelOf("ja")).aiIntro);
  assert.ok(ja.includes('href="/ai-prediction"'));
  assert.ok(ja.includes("AI予想の仕組みと成績"));
  const en = aiIntroHtml((await modelOf("en")).aiIntro);
  assert.ok(!en.includes("/ai-prediction"));
});

await check("3. 入口の定数が spec の字のまま", () => {
  assert.equal(AI_PREDICTION_ENTRY.href, "/ai-prediction");
  assert.equal(AI_PREDICTION_ENTRY.text, "AI予想の仕組みと成績");
  assert.equal(AI_PREDICTION_ENTRY.note, "（外れも含む全件を載せています）");
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\nverify-ai-prediction-entry: すべて通った");
