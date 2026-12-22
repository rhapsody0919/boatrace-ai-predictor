#!/usr/bin/env node
/**
 * トップ（/）と /today の生の HTML の head（src/pure/pageHead.js の topPageHead・todayPageHead）が、人の画面と同じ title・description・canonical を作り、外枠に壊さず差し込めること。
 *
 * 人の画面の出所を import して照らす（src の本文は読まない）: トップは ja の meta.title・meta.description（getJaT）、/today は src/data/morningDigestCopy.js の MORNING_DIGEST_META。
 * 1. トップ: title・description は画面と同じ、canonical は https://www.boat-ai.jp/ 、JSON-LD は無い
 * 2. /today: title・description・canonical は MORNING_DIGEST_META と同じ（canonical は ?date= に依らず /today）、JSON-LD は ホーム → 本日のデータ一覧 の BreadcrumbList 1つ
 * 3. 差し込み: title はちょうど1つで画面の値、description・canonical が1つずつ。外枠の既定の title とは違う値になる（トップの外枠の title は画面の title と別）
 */
import assert from "node:assert/strict";
import { injectPageHead, todayPageHead, topPageHead } from "../../src/pure/pageHead.js";
import { MORNING_DIGEST_META } from "../../src/data/morningDigestCopy.js";
import { getJaT } from "../../api/_lib/botPage.js";

const t = await getJaT();
const shell = [
  "<!doctype html>",
  '<html lang="ja">',
  "<head>",
  '<meta charset="UTF-8" />',
  "<title>ボートレースのデータ分析とAI予想が無料｜競艇 龍神レーダー</title>",
  '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>',
  "</head>",
  '<body><div id="root"></div></body>',
  "</html>",
].join("\n");

const count = (html, re) => (html.match(re) ?? []).length;
const check = (html, head) => {
  assert.equal(count(html, /<title[ >]/g), 1);
  assert.ok(html.includes(`>${head.title}</title>`), "title は画面の値");
  assert.equal(count(html, /<meta name="description"/g), 1);
  assert.equal(count(html, /<link rel="canonical"/g), 1);
  assert.ok(html.includes(`<link rel="canonical" href="${head.canonical}"`), "canonical");
  assert.ok(!html.includes("<title>ボートレースのデータ分析とAI予想が無料"), "外枠の既定の title は残らない");
};

// 1. トップ
const top = topPageHead({ title: t("meta.title"), description: t("meta.description") });
assert.equal(top.title, t("meta.title"));
assert.equal(top.description, t("meta.description"));
assert.equal(top.canonical, "https://www.boat-ai.jp/");
assert.deepEqual(top.jsonLd, []);
assert.ok(top.title.includes("龍神レーダー") && top.description.includes("AI予想"), "トップの title・description");
assert.ok(top.title.length > 0 && top.description.length > 0);
const topHtml = injectPageHead(shell, top);
assert.notEqual(topHtml, null);
check(topHtml, top);

// 2. /today
const today = todayPageHead({ title: MORNING_DIGEST_META.title, description: MORNING_DIGEST_META.description, homeName: "ホーム", pageName: "本日のデータ一覧" });
assert.equal(today.title, MORNING_DIGEST_META.title);
assert.equal(today.description, MORNING_DIGEST_META.description);
assert.equal(today.canonical, MORNING_DIGEST_META.canonical);
assert.equal(today.canonical, "https://www.boat-ai.jp/today");
// 画面の文言の固定（D80: /today の title は「荒れるレース・鉄板寄りの判断材料｜開催全レースから」。出所を書き換えたら画面と一緒に直す）
assert.ok(today.title.includes("荒れるレース・鉄板寄りの判断材料｜開催全レースから"), "/today の title");
assert.ok(today.description.includes("全レース"), "/today の description");
assert.equal(today.jsonLd.length, 1);
assert.equal(today.jsonLd[0]["@type"], "BreadcrumbList");
assert.deepEqual(today.jsonLd[0].itemListElement.map((e) => e.name), ["ホーム", "本日のデータ一覧"]);
const todayHtml = injectPageHead(shell, today);
assert.notEqual(todayHtml, null);
check(todayHtml, today);

// 3. 値が欠ける・サイトの外の canonical は差し込まない（呼び手は外枠のまま返す）
assert.equal(injectPageHead(shell, topPageHead({ title: "", description: "d" })), null);
assert.equal(injectPageHead(shell, { ...today, canonical: "https://evil.example/today" }), null);
// 外枠に description か canonical が既にあれば差し込まない（二重にしない）
assert.equal(injectPageHead(topHtml, top), null);

console.log("verify-page-head-top-today: OK");
