#!/usr/bin/env node
/**
 * /races（結果の入口）と /races/:date（日付の一覧）の生の HTML の head が、全ての UA に同じ title・description・canonical・パンくずを返し、入切が効くこと。
 *
 * 1. pageHeadListRoute は /races と実在する日の /races/:date だけを対象にする（会場ページ・末尾の /・言語の接頭辞・実在しない日は対象の外）。pageHeadRoute は変えない
 * 2. PAGE_HEAD_KINDS に racesIndex・dateList が無ければ差し込まず外枠も取らない。あれば人・Googlebot で同じ HTML、canonical は1つ
 * 3. /races の title は「昨日」の語で日付を入れず、description は昨日（JST）の日付を持つ。パンくずは ホーム → 過去のレース結果（画面・日付ページの BreadcrumbList と同じ名前）
 * 4. 日付の一覧は、過去日・本日は「結果・配当」、先の日は「出走表」の title（画面と同じ関数）。パンくずは本日・先の日で「過去のレース結果」を挟まない
 */
import assert from "node:assert/strict";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";
import { getRacesIndexMeta, pageHeadListRoute, pageHeadRoute } from "../../src/pure/pageHead.js";

const SHELL = '<!doctype html>\n<html lang="ja">\n<head>\n<title>既定の title</title>\n</head>\n<body></body>\n</html>';
const UAS = [
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
];
const ENV = { PAGE_HEAD_KINDS: "racesIndex,dateList" };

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

const headOf = (html) => html.slice(0, html.indexOf("</head>"));
const breadcrumbOf = (html) => {
  const ld = JSON.parse(/<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/.exec(html)[1]);
  assert.equal(ld["@type"], "BreadcrumbList");
  return ld.itemListElement.map((x) => x.name);
};

const jstDay = (offset) => {
  const d = new Date(Date.now() + 9 * 3600 * 1000 + offset * 86400 * 1000);
  return d.toISOString().slice(0, 10);
};

await check("1. pageHeadListRoute の対象と、pageHeadRoute が変わらないこと", () => {
  assert.deepEqual(pageHeadListRoute("/races"), { kind: "racesIndex" });
  assert.deepEqual(pageHeadListRoute("/races/2026-12-14"), { kind: "dateList", date: "2026-12-14" });
  for (const p of ["/races/", "/races/2026-02-30", "/races/2026-12-14/", "/races/2026-12-14/1", "/en/races", "/races/x", "/"]) {
    assert.equal(pageHeadListRoute(p), null, p);
  }
  assert.equal(pageHeadRoute("/races"), null);
  assert.equal(pageHeadRoute("/races/2026-12-14"), null);
});

await check("2. 入切: 無ければ差し込まず外枠も取らない。あれば全 UA に同じ HTML・canonical は1つ", async () => {
  for (const path of ["/races", "/races/2026-12-14"]) {
    for (const env of [{}, { PAGE_HEAD_KINDS: "pastVenue,race" }]) {
      const { res, calls } = await run(path, UAS[0], env);
      assert.equal(res, undefined, path);
      assert.deepEqual(calls, [], path);
    }
    const html = [];
    for (const ua of UAS) {
      const { res, calls } = await run(path, ua, ENV);
      assert.equal(res?.status, 200, path);
      assert.deepEqual(calls, ["https://www.boat-ai.jp/index.html"]);
      html.push(await res.text());
    }
    assert.equal(html[0], html[1], path);
    const head = headOf(html[0]);
    assert.equal([...head.matchAll(/rel="canonical"/g)].length, 1, path);
    assert.ok(head.includes(`href="https://www.boat-ai.jp${path}"`), path);
  }
});

await check("3. /races: title は「昨日」で日付なし、description は昨日の日付、パンくずは過去のレース結果", async () => {
  const { res } = await run("/races", UAS[0], ENV);
  const html = await res.text();
  const head = headOf(html);
  const meta = getRacesIndexMeta();
  assert.match(meta.title, /^ボートレース結果 昨日/);
  assert.doesNotMatch(meta.title, /\d月\d+日/);
  assert.ok(head.includes(`>${meta.title}</title>`));
  const [y, m, d] = jstDay(-1).split("-").map(Number);
  assert.ok(meta.description.includes(`昨日（${y}年${m}月${d}日(`), meta.description);
  assert.doesNotMatch(meta.title, /今日|速報/);
  assert.deepEqual(breadcrumbOf(html), ["ホーム", "過去のレース結果"]);
});

await check("4. /races/:date: 過去日・本日は結果・配当、先の日は出走表。パンくずも画面と同じ", async () => {
  const past = await (await run("/races/2026-10-16", UAS[0], ENV)).res.text();
  assert.match(headOf(past), /<title[^>]*>2026年10月16日\(金\)の競艇結果・配当/);
  assert.deepEqual(breadcrumbOf(past), ["ホーム", "過去のレース結果", "2026年10月16日(金)"]);

  const today = jstDay(0);
  const nowHtml = await (await run(`/races/${today}`, UAS[0], ENV)).res.text();
  assert.match(headOf(nowHtml), /の競艇結果・配当/);
  assert.equal(breadcrumbOf(nowHtml).length, 2);

  const future = await (await run(`/races/${jstDay(3)}`, UAS[0], ENV)).res.text();
  assert.match(headOf(future), /のボートレース出走表/);
  assert.equal(breadcrumbOf(future).length, 2);
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\nverify-page-head-races-list: すべて通った");
