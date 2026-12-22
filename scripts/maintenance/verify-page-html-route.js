#!/usr/bin/env node
/**
 * 生の本文の関数への rewrite（api/_lib/pageHtmlRoute.js と middleware.js の枝、段4a）が、PAGE_HTML_KINDS が未設定のとき今のまま（rewrite しない）、
 * 設定した種類だけ・日本語の / ・ /today ・ /venue/1〜24 だけを関数へ向け、クエリを落とし、/today?date= と POST を向けず、AI の UA の bot-page を奪わないことを守る。
 * 外部には繋がない（middleware を直に呼ぶ）。
 */
import assert from "node:assert/strict";
import middleware from "../../middleware.js";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";
import { pageHtmlKindsOf, pageHtmlTarget } from "../../api/_lib/pageHtmlRoute.js";

const get = (pathname, search = "", method = "GET") => ({ method, pathname, search });

// 判定: 切（未設定・空・知らない名前）は常に null
for (const v of [undefined, "", " ", "x,y"]) assert.equal(pageHtmlTarget(get("/"), { PAGE_HTML_KINDS: v, PAGE_HTML_ENABLED: "1" }), null, `切: ${JSON.stringify(v)}`);
assert.deepEqual([...pageHtmlKindsOf(" venue, top ,zzz")].sort(), ["top", "venue"]);

// 入切は2つの両方: PAGE_HTML_ENABLED が "1" でなければ、KINDS に何が入っていても向けない（関数の「切」の応答を人・検索のクローラーに出さない）
for (const enabled of [undefined, "", "0", "true", " 1"]) {
  for (const p of ["/", "/today", "/venue/5"]) {
    assert.equal(pageHtmlTarget(get(p), { PAGE_HTML_KINDS: "venue,today,top", PAGE_HTML_ENABLED: enabled }), null, `ENABLED=${JSON.stringify(enabled)}: ${p}`);
  }
}
// 種類ごと: 入れた種類だけ向く
const only = (kinds, req) => pageHtmlTarget(req, { PAGE_HTML_KINDS: kinds, PAGE_HTML_ENABLED: "1" });
assert.equal(only("venue", get("/venue/5")), "/api/page-html/venue/5");
assert.equal(only("venue", get("/today")), null);
assert.equal(only("venue", get("/")), null);
assert.equal(only("today", get("/today")), "/api/page-html/today");
assert.equal(only("today", get("/venue/5")), null);
assert.equal(only("top", get("/")), "/api/page-html/top");
assert.equal(only("top", get("/today")), null);
assert.equal(only("venue,today,top", get("/")), "/api/page-html/top");

// 会場コード: 1〜24 だけ（0・25・先頭0・数字以外・末尾の / ・言語版は対象外）
for (const n of [1, 9, 10, 19, 20, 24]) assert.equal(only("venue", get(`/venue/${n}`)), `/api/page-html/venue/${n}`, `会場 ${n}`);
for (const p of ["/venue/0", "/venue/25", "/venue/05", "/venue/abc", "/venue/", "/venue/5/x", "/en/venue/5", "/en", "/ko/", "/venue/5/"]) {
  assert.equal(only("venue,today,top", get(p)), null, p);
}
// クエリ: /today?date= は人の画面がその日を出すので向けない。ほかのクエリは落として向ける
assert.equal(only("today", get("/today", "?date=2026-12-01")), null);
assert.equal(only("today", get("/today", "?utm_source=x")), "/api/page-html/today");
assert.equal(only("top", get("/", "?utm_source=x")), "/api/page-html/top");
// メソッド: GET・HEAD だけ
assert.equal(only("top", get("/", "", "HEAD")), "/api/page-html/top");
for (const m of ["POST", "PUT", "DELETE", "OPTIONS"]) assert.equal(only("top", get("/", "", m)), null, m);

// middleware: 切なら今のまま（本文の関数へは向けない）、入ならクエリを落として向ける。AI の UA の bot-page が先に勝つ
const HUMAN = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const rewriteOf = async (path, { ua = HUMAN, method = "GET" } = {}) => {
  const res = await middleware(new Request(`https://www.boat-ai.jp${path}`, { method, headers: { "user-agent": ua } }));
  return res?.headers.get("x-middleware-rewrite") ?? null;
};
// 回帰の固定: 切（未設定・空・関係ない種類だけ）のとき、middleware の応答は今まで（この枝を足す前）と同じ＝最後の respondWithPageHead の応答そのもの
// （PAGE_HEAD_KINDS 未設定なら undefined＝素通りで、本文・ヘッダを1つも足さない）。人の UA の /・/today・/venue/N・/race/ID・/ai-prediction・/racer/N で見る
const sameAsBefore = async (path, ua = HUMAN) => {
  const mk = () => new Request(`https://www.boat-ai.jp${path}`, { headers: { "user-agent": ua } });
  const got = await middleware(mk());
  const before = await respondWithPageHead(mk());
  assert.equal(got === undefined, before === undefined, `${path}: 素通りかどうかが今までと同じ`);
  if (got && before) {
    assert.equal(got.status, before.status, `${path}: status`);
    assert.deepEqual([...got.headers].sort(), [...before.headers].sort(), `${path}: header`);
    assert.equal(await got.text(), await before.text(), `${path}: body`);
  }
  assert.ok(!(got?.headers.get("x-middleware-rewrite") ?? "").includes("/api/page-html/"), `${path}: 切は関数へ向けない`);
};
const savedKinds = process.env.PAGE_HTML_KINDS;
const savedEnabled = process.env.PAGE_HTML_ENABLED;
const savedHead = process.env.PAGE_HEAD_KINDS;
try {
  delete process.env.PAGE_HEAD_KINDS;
  for (const kinds of [undefined, "", "  ", "unknown"]) {
    if (kinds === undefined) delete process.env.PAGE_HTML_KINDS; else process.env.PAGE_HTML_KINDS = kinds;
    for (const p of ["/", "/today", "/venue/5", "/race/2026-12-21-05-01", "/ai-prediction", "/racer/1234", "/today?date=2026-12-01"]) await sameAsBefore(p);
  }
  // 種類を1つだけ入れても、入れていない種類のパスは今までと同じ（ENABLED が入っていても）
  process.env.PAGE_HTML_ENABLED = "1";
  process.env.PAGE_HTML_KINDS = "venue";
  for (const p of ["/", "/today"]) await sameAsBefore(p);
  // KINDS だけ入れて ENABLED を入れ忘れても、今までと同じ応答（人・Googlebot に関数の「切」の応答＝noindex を出さない）
  delete process.env.PAGE_HTML_ENABLED;
  process.env.PAGE_HTML_KINDS = "venue,today,top";
  for (const p of ["/", "/today", "/venue/5"]) {
    await sameAsBefore(p);
    await sameAsBefore(p, "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)");
  }
} finally {
  if (savedKinds === undefined) delete process.env.PAGE_HTML_KINDS; else process.env.PAGE_HTML_KINDS = savedKinds;
  if (savedHead === undefined) delete process.env.PAGE_HEAD_KINDS; else process.env.PAGE_HEAD_KINDS = savedHead;
  if (savedEnabled === undefined) delete process.env.PAGE_HTML_ENABLED; else process.env.PAGE_HTML_ENABLED = savedEnabled;
}

const saved = process.env.PAGE_HTML_KINDS;
const savedOn = process.env.PAGE_HTML_ENABLED;
try {
  delete process.env.PAGE_HTML_KINDS;
  for (const p of ["/", "/today", "/venue/5"]) assert.ok(!String(await rewriteOf(p)).includes("/api/page-html/"), `未設定は今のまま: ${p}`);
  process.env.PAGE_HTML_KINDS = "venue,today,top";
  process.env.PAGE_HTML_ENABLED = "1";
  assert.equal(await rewriteOf("/venue/5?utm_source=x"), "https://www.boat-ai.jp/api/page-html/venue/5", "クエリは落とす");
  assert.equal(await rewriteOf("/today"), "https://www.boat-ai.jp/api/page-html/today");
  assert.equal(await rewriteOf("/"), "https://www.boat-ai.jp/api/page-html/top");
  assert.ok(!String(await rewriteOf("/today?date=2026-12-01")).includes("/api/page-html/"), "/today?date= は向けない");
  assert.ok(!String(await rewriteOf("/", { method: "POST" })).includes("/api/page-html/"), "POST は向けない");
  assert.match(String(await rewriteOf("/", { ua: "Mozilla/5.0 (compatible; GPTBot/1.1; +https://openai.com/gptbot)" })), /\/api\/bot-page\//, "AI の UA は bot-page のまま");
} finally {
  if (saved === undefined) delete process.env.PAGE_HTML_KINDS; else process.env.PAGE_HTML_KINDS = saved;
  if (savedOn === undefined) delete process.env.PAGE_HTML_ENABLED; else process.env.PAGE_HTML_ENABLED = savedOn;
}
console.log("verify-page-html-route: OK");
