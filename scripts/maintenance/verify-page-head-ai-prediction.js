#!/usr/bin/env node
/**
 * /ai-prediction の生の HTML の head（kind=aiPrediction、材料の要らない種類）が、そのパスだけで全ての UA に画面と同じ title・description・canonical・パンくずを返し、入切と matcher が効くこと。
 *
 * 1. pageHeadRoute は /ai-prediction だけを aiPrediction にする（末尾の /・言語の接頭辞・クエリつきの別のパスは対象の外）
 * 2. PAGE_HEAD_KINDS に aiPrediction が無ければ差し込まない。あれば人・Googlebot で同じ HTML、title・description は画面の値（AI_PREDICTION_*）、canonical は1つ
 * 3. パンくずの JSON-LD は ホーム → AI予想の仕組みと成績 の2項目。title に回収率・的中率を入れない（方針: 土俵に乗らない）
 * 4. middleware の matcher に /ai-prediction がある（無いと Vercel が middleware を起動しない）
 */
import assert from "node:assert/strict";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";
import { config } from "../../middleware.js";
import { pageHeadRoute } from "../../src/pure/pageHead.js";
import { AI_PREDICTION_DESCRIPTION, AI_PREDICTION_TITLE } from "../../src/pure/aiPredictionPage.js";

const SHELL = [
  "<!doctype html>",
  "<html lang=\"ja\">",
  "<head>",
  "<title>既定の title</title>",
  "</head>",
  "<body></body>",
  "</html>",
].join("\n");
const UAS = {
  human: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};

// 画面と同じ値を、定数を import せず字で固定する（定数を直すと、ここも意図して直すことになる）
const EXPECTED_TITLE = "AI予想の仕組みと成績｜外れも含む全件の実績";
const EXPECTED_DESCRIPTION =
  "龍神レーダーの AI予想の仕組みと、外れも含む全件の成績を公開。AI予想に従った場合の回収率は測っていません。";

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

async function run(path, ua, env) {
  const calls = [];
  const res = await respondWithPageHead(
    new Request(`https://www.boat-ai.jp${path}`, { headers: { "user-agent": ua } }),
    {
      env,
      fetchImpl: async (url) => {
        calls.push(String(url));
        return new Response(SHELL, { status: 200 });
      },
      log: () => undefined,
    },
  );
  return { res, calls };
}

await check("1. pageHeadRoute は /ai-prediction だけを対象にする", () => {
  assert.deepEqual(pageHeadRoute("/ai-prediction"), { kind: "aiPrediction" });
  for (const p of ["/ai-prediction/", "/en/ai-prediction", "/ai-predictions", "/ai-prediction/x", "/accuracy"]) {
    assert.equal(pageHeadRoute(p), null, p);
  }
});

await check("2. 入切: 無ければ差し込まず外枠も取らない。あれば全 UA に同じ HTML", async () => {
  for (const env of [{}, { PAGE_HEAD_KINDS: "pastVenue,race" }]) {
    const { res, calls } = await run("/ai-prediction", UAS.human, env);
    assert.equal(res, undefined);
    assert.deepEqual(calls, []);
  }
  const env = { PAGE_HEAD_KINDS: "aiPrediction" };
  const html = [];
  for (const ua of Object.values(UAS)) {
    const { res, calls } = await run("/ai-prediction", ua, env);
    assert.equal(res?.status, 200);
    assert.deepEqual(calls, ["https://www.boat-ai.jp/index.html"]);
    html.push(await res.text());
  }
  assert.equal(html[0], html[1]);
  const head = html[0].slice(0, html[0].indexOf("</head>"));
  assert.ok(head.includes(`>${EXPECTED_TITLE}</title>`));
  assert.ok(head.includes(`content="${EXPECTED_DESCRIPTION}"`));
  assert.equal(AI_PREDICTION_TITLE, EXPECTED_TITLE);
  assert.equal(AI_PREDICTION_DESCRIPTION, EXPECTED_DESCRIPTION);
  assert.equal([...head.matchAll(/rel="canonical"/g)].length, 1);
  assert.ok(head.includes('href="https://www.boat-ai.jp/ai-prediction"'));
});

await check("3. パンくずは2項目、title に回収率・的中率を入れない", async () => {
  const { res } = await run("/ai-prediction", UAS.human, { PAGE_HEAD_KINDS: "aiPrediction" });
  const html = await res.text();
  const ld = JSON.parse(/<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/.exec(html)[1]);
  assert.equal(ld["@type"], "BreadcrumbList");
  assert.deepEqual(
    ld.itemListElement.map((x) => [x.name, x.item]),
    [
      ["ホーム", "https://www.boat-ai.jp/"],
      ["AI予想の仕組みと成績", "https://www.boat-ai.jp/ai-prediction"],
    ],
  );
  assert.doesNotMatch(AI_PREDICTION_TITLE, /回収率|的中率/);
});

await check("4. matcher に /ai-prediction がある", () => {
  assert.ok(config.matcher.includes("/ai-prediction"));
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\nverify-page-head-ai-prediction: すべて通った");
