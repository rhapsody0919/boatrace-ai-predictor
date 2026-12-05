#!/usr/bin/env node
/**
 * 節のページ（/venue/{1〜24}/meet/{初日}）の生の HTML の head の差し込みが、PAGE_HEAD_KINDS に meet があるときだけ、画面が索引させる節に、画面と同じ title・description・自分を指す canonical を入れること（BOA-1748）。
 *
 * 取得の関数を差し替えて src/pure/pageHead.js・api/_lib/pageHeadMiddleware.js・api/_lib/pageHeadMeet.js を直に呼ぶ（ネットに出ない）。
 * 1. route: /venue/{1〜24}/meet/{実在する日} だけが kind=meet で、材料は /api/page-head/v1/meet/{会場}-{初日}。0埋め・範囲外・実在しない日・
 *    言語の接頭辞・末尾の / は対象の外。/venue/{N} は今どおり venue
 * 2. middleware: PAGE_HEAD_KINDS に meet が無い（未設定・ほかの種類だけ）と、外枠も材料も取らず素通り。あれば材料を取って差し込む
 * 3. 材料の関数: race_series を会場と初日で読み anon キーだけを送る。title・description は ja の meetPage.metaTitle・metaDescription に
 *    NFKC でそろえた節名を入れた画面と同じ文、canonical は https://www.boat-ai.jp/venue/{N}/meet/{初日}、パンくずは ホーム › 会場 › 節名
 * 4. 画面が索引させない節（行が無い・節名が無い・グレードが SG・G1・G2 の外・グランプリ等の題・初日が今日より後）は 404・no-store で素通り
 * 5. 読みの失敗・壊れた行・鍵が無いは 503・no-store。形の外は 404、GET・HEAD の外は 405
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pageHeadApiRoute } from "../../src/pure/pageHead.js";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";
import { createMeetHeadHandler, createMeetSource, respondMeetHead } from "../../api/_lib/pageHeadMeet.js";

const JA = JSON.parse(readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8"));
const ENV = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon-key-value", SUPABASE_SERVICE_KEY: "service-sentinel" };
const ROW = {
  venue_code: 12, start_date: "2026-10-01", end_date: "2026-10-06", total_days: 6,
  class_code: "G1", kind: "g1", grade: "G1", title: "Ｇ１太閤賞競走開設６９周年記念",
};

// REST の差し替え。送った要求（URL と見出し）を残す
const fakeRest = (rows, { status = 200, raw } = {}) => {
  const sent = [];
  return {
    sent,
    fetchImpl: async (url, init) => {
      sent.push(JSON.stringify({ url: String(url), headers: init.headers }));
      return raw ? raw() : new Response(JSON.stringify(rows), { status });
    },
  };
};

const call = (getSeries, { url = "/api/page-head/v1/meet/12-2026-10-01", method = "GET", today = "2026-12-05" } = {}) =>
  respondMeetHead({ method, url }, { getSeries, today: () => today, getJa: () => JA });
const sourceOf = (rows, opts) => createMeetSource({ fetchImpl: fakeRest(rows, opts).fetchImpl, env: ENV });

// 503 の行の console.error を黙らせて呼ぶ
const silenced = (fn) => {
  const original = console.error;
  console.error = () => {};
  return Promise.resolve().then(fn).finally(() => {
    console.error = original;
  });
};

const results = [];
const check = (name, fn) =>
  Promise.resolve()
    .then(fn)
    .then(
      () => results.push({ name, ok: true }),
      (error) => results.push({ name, ok: false, message: error.message }),
    );

await check("1. route は節の形だけを kind=meet にする", async () => {
  assert.deepEqual(pageHeadApiRoute("/venue/12/meet/2026-12-15"), { kind: "meet", apiPath: "/api/page-head/v1/meet/12-2026-12-15" });
  assert.deepEqual(pageHeadApiRoute("/venue/1/meet/2024-02-29"), { kind: "meet", apiPath: "/api/page-head/v1/meet/1-2024-02-29" });
  assert.equal(pageHeadApiRoute("/venue/12").kind, "venue");
  for (const p of [
    "/venue/012/meet/2026-12-15", "/venue/0/meet/2026-12-15", "/venue/25/meet/2026-12-15", "/venue/12/meet/2026-02-30",
    "/venue/12/meet/2026-12-15/", "/venue/12/meet", "/venue/12/meet/20261215", "/en/venue/12/meet/2026-12-15",
  ]) {
    assert.equal(pageHeadApiRoute(p), null, p);
  }
});

const SHELL = '<!doctype html><html lang="ja"><head><meta charset="UTF-8" /><title>既定</title></head><body></body></html>';
async function runMiddleware(env) {
  const calls = [];
  const fetchImpl = async (url) => {
    const { pathname } = new URL(String(url));
    calls.push(pathname);
    if (pathname === "/index.html") return new Response(SHELL);
    const head = { v: 1, kind: "meet", title: "節の title", description: "節の説明", canonical: "https://www.boat-ai.jp/venue/12/meet/2026-10-01", jsonLd: [] };
    return new Response(JSON.stringify(head), { headers: { "content-type": "application/json" } });
  };
  const res = await respondWithPageHead(new Request("https://www.boat-ai.jp/venue/12/meet/2026-10-01"), {
    env, fetchImpl, log: () => {}, waitUntil: () => {},
  });
  return { res, calls };
}

await check("2. middleware は PAGE_HEAD_KINDS に meet があるときだけ差し込む", async () => {
  for (const env of [{}, { PAGE_HEAD_KINDS: "" }, { PAGE_HEAD_KINDS: "venue,race,racer,pastVenue" }]) {
    const { res, calls } = await runMiddleware(env);
    assert.equal(res, undefined, JSON.stringify(env));
    assert.deepEqual(calls, [], JSON.stringify(env));
  }
  const { res, calls } = await runMiddleware({ PAGE_HEAD_KINDS: "venue, meet" });
  assert.equal(res?.status, 200);
  assert.deepEqual(calls.sort(), ["/api/page-head/v1/meet/12-2026-10-01", "/index.html"]);
  const html = await res.text();
  assert.ok(html.includes('<title data-page-head="既定">節の title</title>'));
  assert.equal(html.match(/rel="canonical"/g)?.length, 1);
  assert.ok(html.includes('<link rel="canonical" href="https://www.boat-ai.jp/venue/12/meet/2026-10-01"'));
  assert.ok(!/noindex/.test(html), "noindex を足した");
});

await check("3. 画面と同じ title・description・自分を指す canonical・パンくず。anon キーだけを送る", async () => {
  const rest = fakeRest([ROW]);
  const res = await call(createMeetSource({ fetchImpl: rest.fetchImpl, env: ENV }));
  assert.equal(rest.sent.length, 1);
  const sent = rest.sent[0];
  assert.ok(sent.includes("/rest/v1/race_series?venue_code=eq.12&start_date=eq.2026-10-01"), sent);
  assert.ok(sent.includes("anon-key-value"));
  assert.ok(!sent.includes("service-sentinel"), "service の鍵を送った");
  assert.equal(res.status, 200);
  assert.equal(res.headers["Cache-Control"], "public, max-age=0, s-maxage=86400, stale-while-revalidate=3600, stale-if-error=3600");
  const { v, kind, title, description, canonical, jsonLd } = JSON.parse(res.body);
  assert.deepEqual([v, kind], [1, "meet"]);
  assert.equal(title, "住之江競艇 G1太閤賞競走開設69周年記念 得点率ランキング・準優ボーダー | 龍神レーダー");
  assert.equal(
    description,
    "住之江競艇（ボートレース住之江）G1太閤賞競走開設69周年記念の全選手の得点率ランキングと準優ボーダー、準優勝戦・優勝戦の勝ち上がりメンバーを一覧で。予選最終日は勝負駆けの選手も分かります。",
  );
  assert.equal(canonical, "https://www.boat-ai.jp/venue/12/meet/2026-10-01");
  assert.deepEqual(jsonLd.map((x) => x["@type"]), ["BreadcrumbList"]);
  assert.deepEqual(jsonLd[0].itemListElement.map((x) => [x.name, x.item]), [
    ["ホーム", "https://www.boat-ai.jp/"],
    ["住之江", "https://www.boat-ai.jp/venue/12"],
    ["G1太閤賞競走開設69周年記念", "https://www.boat-ai.jp/venue/12/meet/2026-10-01"],
  ]);
  // 初日が今日の節は差し込む（開幕の日）
  assert.equal((await call(sourceOf([ROW]), { today: "2026-10-01" })).status, 200);
});

await check("4. 画面が索引させない節・節名の無い節は 404・no-store（素通り）", async () => {
  const cases = [
    ["行が無い", [], {}],
    ["節名が無い", [{ ...ROW, title: null }], {}],
    ["節名が空白だけ", [{ ...ROW, title: "　" }], {}],
    ["G3", [{ ...ROW, grade: "G3", class_code: "G3", kind: "g3" }], {}],
    ["grade が無い", [{ ...ROW, grade: null }], {}],
    ["グランプリ", [{ ...ROW, grade: "SG", class_code: "SG", kind: "sg", title: "ＳＧ第４１回グランプリ" }], {}],
    ["開幕前", [ROW], { today: "2026-09-30" }],
  ];
  for (const [name, rows, opts] of cases) {
    const res = await call(sourceOf(rows), opts);
    assert.equal(res.status, 404, name);
    assert.equal(res.headers["Cache-Control"], "no-store", name);
  }
});

await check("5. 読みの失敗は 503、形の外は 404、405、ハンドラの口", async () => {
  const failing = [
    sourceOf([ROW], { status: 500 }),
    createMeetSource({ fetchImpl: fakeRest([], { raw: () => new Response('{"message":"x"}') }).fetchImpl, env: ENV }),
    createMeetSource({ fetchImpl: async () => { throw new TypeError("fetch failed"); }, env: ENV }),
    createMeetSource({ fetchImpl: fakeRest([ROW]).fetchImpl, env: { SUPABASE_URL: "https://x.supabase.co" } }),
    sourceOf([{ ...ROW, total_days: 9 }]),
  ];
  for (const getSeries of failing) {
    const res = await silenced(() => call(getSeries));
    assert.equal(res.status, 503);
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.equal(res.headers["Retry-After"], "300");
  }
  for (const url of ["/api/page-head/v1/meet/012-2026-10-01", "/api/page-head/v1/meet/25-2026-10-01", "/api/page-head/v1/meet/12", "/api/page-head/v1/meet/12-2026-10-01/x", "/venue/12/meet/2026-10-01"]) {
    assert.equal((await call(sourceOf([ROW]), { url })).status, 404, url);
  }
  assert.equal((await call(sourceOf([ROW]), { method: "POST" })).status, 405);
  const out = { statusCode: 0, body: "unset" };
  await createMeetHeadHandler({ getSeries: sourceOf([ROW]), today: () => "2026-12-05", getJa: () => JA })(
    { method: "HEAD", url: "/api/page-head/v1/meet/12-2026-10-01" },
    { set statusCode(v) { out.statusCode = v; }, setHeader() {}, end(b) { out.body = b; } },
  );
  assert.deepEqual([out.statusCode, out.body], [200, undefined]);
});

for (const r of results) {
  if (r.ok) console.log(`ok   ${r.name}`);
  else console.error(`FAIL ${r.name}\n     ${r.message}`);
}
const failed = results.filter((r) => !r.ok).length;
if (failed > 0) {
  console.error(`\n${failed} 件の失敗`);
  process.exit(1);
}
console.log("\nverify-page-head-meet: すべて通った");
