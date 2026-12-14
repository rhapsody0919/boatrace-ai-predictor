#!/usr/bin/env node
/**
 * /ai-prediction の AI クローラー向けスナップショット（ADR-0032 追記）の配り分けと失敗の見え方が壊れていないこと。
 *
 * 1. AI クローラーの UA だけが /ai-prediction で ai-snapshots/ai-prediction.html を受ける（人・Googlebot・UA なしは null）。末尾の /・言語の接頭辞は対象の外
 * 2. 配る対象は middleware の matcher に入っている（無いと Vercel が middleware を起動しない）
 * 3. 生成の失敗は status.aiPrediction に出て、毎日の照合の一覧（failedSnapshotGroups）に載る
 */
import assert from "node:assert/strict";
import { AI_CRAWLER_USER_AGENTS, resolveSnapshotPath } from "../../src/config/aiCrawlerBots.js";
import { config } from "../../middleware.js";
import { addSnapshotGroup, failedSnapshotGroups } from "../lib/snapshotStatus.js";

let failures = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

const BOT = `Mozilla/5.0 (compatible; ${AI_CRAWLER_USER_AGENTS[0]}/1.0)`;
const HUMAN = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

check("1. AI クローラーだけがスナップショットを受ける", () => {
  assert.equal(resolveSnapshotPath("/ai-prediction", BOT), "/ai-snapshots/ai-prediction.html");
  for (const ua of [HUMAN, GOOGLEBOT, ""]) assert.equal(resolveSnapshotPath("/ai-prediction", ua), null, ua);
  for (const p of ["/ai-prediction/", "/en/ai-prediction", "/ai-predictions"]) {
    assert.equal(resolveSnapshotPath(p, BOT), null, p);
  }
});

check("2. matcher に /ai-prediction がある", () => {
  assert.ok(config.matcher.includes("/ai-prediction"));
});

check("3. 生成の失敗が status と毎日の照合の一覧に出る", () => {
  const ok = { ok: true };
  addSnapshotGroup(ok, [""], "aiPrediction", { total: 1, failed: [] });
  assert.equal(ok.ok, true);
  assert.deepEqual(failedSnapshotGroups(ok), []);
  const ng = { ok: true };
  addSnapshotGroup(ng, [""], "aiPrediction", { total: 1, failed: [{ id: "ai-prediction", error: "x" }] });
  assert.equal(ng.ok, false);
  assert.equal(failedSnapshotGroups(ng).length, 1);
  assert.match(failedSnapshotGroups(ng)[0], /aiPrediction/);
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\nverify-ai-prediction-snapshot: すべて通った");
