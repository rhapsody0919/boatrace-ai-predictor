#!/usr/bin/env node
/**
 * 生の HTML の本文の材料の読み（api/_lib/pageHtmlData.js）と HTML への描画（api/_lib/pageHtmlRender.js）を守る。
 * 読み: 画面と同じ4表を塊に分けて取り、中止・欠場を画面と同じに判定し、読めない・形が違う・1000行に達したときは throw（「0件」にしない）。
 * 描画: 全ての値をエスケープし、外枠の #root にちょうど1つだけ入れ、4件目からの hidden が付き、service_role の字を持たない。
 * DB・ネットワークは使わない（fetch を差し替える。本物の index.html を外枠に使う）。
 */
import assert from "node:assert/strict";
import { PageHtmlFetchError, readPicksDay } from "../../api/_lib/pageHtmlData.js";
import { fingerprintOf, injectRawBody, renderBodyHtml } from "../../api/_lib/pageHtmlRender.js";
import { buildRawBodyModel } from "../../src/pure/rawBody.js";
import { listPicks } from "../../src/pure/todayAiPicks.js";

const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test" };
const ids = Array.from({ length: 150 }, (_, i) => `2026-12-21-${String((i % 24) + 1).padStart(2, "0")}-${String(Math.floor(i / 24) + 1).padStart(2, "0")}`);
const calls = [];
const fakeFetch = (overrides = {}) => async (url) => {
  const u = decodeURIComponent(String(url));
  calls.push(u);
  const table = u.split("/rest/v1/")[1].split("?")[0];
  const inIds = (u.match(/race_id=in\.\(([^)]*)\)/)?.[1] ?? "").split(",").filter(Boolean);
  const body =
    overrides[table] ??
    {
      outer_alert_predictions: ids.map((race_id) => ({ race_id, p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] })),
      races: inIds.map((race_id, i) => ({ race_id, venue_code: 1 + (i % 24), race_number: 1, start_time: "10:10:00", cancellation_status: race_id === ids[1] ? "confirmed" : null })),
      race_start_timings: inIds.filter((id) => id === ids[2]).map((race_id) => ({ race_id })),
      race_results: [],
    }[table];
  return { ok: !overrides.status, status: overrides.status ?? 200, json: async () => body };
};

// 読み: 塊に分け、欠場の行だけを取り、中止・欠場を外せる形で返す
const day = await readPicksDay({ date: "2026-12-21", env, fetchImpl: fakeFetch() });
assert.equal(day.predictions.length, 150);
assert.equal(calls.filter((c) => c.includes("/races?")).length, 3, "150件は60件ずつ3塊");
assert.ok(calls.some((c) => c.includes("race_start_timings") && c.includes("finish_mark=eq.欠")), "欠場の行だけ取る");
assert.ok(calls.some((c) => c.includes("race_results") && c.includes("rank1=not.is.null")));
assert.ok(day.absentRaceIds.has(ids[2]));
assert.equal(day.races.get(ids[1]).cancelled, true, "中止は confirmed");
const picks = listPicks(day);
assert.equal(picks.length, 148, "中止と欠場の2レースを外す");

// 読めない・形が違うは投げる（0件にしない）
const bad = async (fn, re) => assert.rejects(fn, (e) => e instanceof PageHtmlFetchError && re.test(e.message));
await bad(() => readPicksDay({ date: "2026-12-21", env, fetchImpl: fakeFetch({ status: 500 }) }), /HTTP 500/);
await bad(() => readPicksDay({ date: "2026-12-21", env, fetchImpl: fakeFetch({ outer_alert_predictions: {} }) }), /配列でない/);
await bad(() => readPicksDay({ date: "2026-12-21", env, fetchImpl: fakeFetch({ outer_alert_predictions: Array.from({ length: 1000 }, (_, i) => ({ race_id: `r${i}`, p_win: [] })) }) }), /1000行/);
await bad(() => readPicksDay({ date: "2026-12-21", env: {}, fetchImpl: fakeFetch() }), /キーが無い/);
await bad(() => readPicksDay({ date: "2026-12-2", env, fetchImpl: fakeFetch() }), /日付の形/);
const empty = await readPicksDay({ date: "2026-12-21", env, fetchImpl: fakeFetch({ outer_alert_predictions: [] }) });
assert.equal(empty.predictions.length, 0, "予想が0件は正常な空（朝の前）");

// 描画: エスケープ・1つだけの差し込み・hidden
// 外枠は index.html と同じ形の見本（<title>・<meta>・空の #root）。ファイルは読まない
const shell = '<!doctype html><html lang="ja"><head><title>見本</title><meta name="description" content="見本"></head><body>\n    <div id="root"></div>\n  </body></html>';
const model = buildRawBodyModel({
  kind: "today", date: "2026-12-21", h1: '見出し<script>alert("x")</script>', picks, disclaimer: "断り&<>",
  venueName: (c) => (c === 1 ? '<b onclick="x">場</b>' : `場${c}`),
});
const body = renderBodyHtml(model);
assert.ok(!body.includes("<script") && !body.includes("<b onclick"), "値は全てエスケープ");
assert.ok(body.includes("&lt;script&gt;") && body.includes("&amp;&lt;&gt;"));
assert.equal(body.match(/data-raw-body="/g).length, 1);
assert.match(body, /data-raw-body="today:[0-9a-f]{12}"/);
assert.equal(body.match(/<li hidden>/g).length, 148 - 3, "4件目から hidden");
assert.match(body, /<a href="\/race\/[^"]+\?tab=aiPrediction">/);
assert.notEqual(fingerprintOf(model), fingerprintOf({ ...model, h1: "別" }), "内容が替われば指紋も替わる");
const html = injectRawBody(shell, body);
assert.ok(html.includes(`<div id="root">${body}</div>`));
assert.equal(html.length, shell.length - '<div id="root"></div>'.length + `<div id="root">${body}</div>`.length, "差し込み以外は外枠のまま（title・meta は変えない）");
assert.equal(injectRawBody(shell.replace('<div id="root"></div>', ""), body), null, "#root が無い");
assert.equal(injectRawBody(shell + '<div id="root"></div>', body), null, "#root が2つ");
assert.equal(injectRawBody(html, body), null, "すでに本文がある");

// 鍵: anon だけ（anon 以外の鍵だけがある環境では読めない＝使わない。送る鍵は anon）
await bad(() => readPicksDay({ date: "2026-12-21", env: { SUPABASE_URL: "https://example.invalid", SUPABASE_SECRET_KEY: "secret-test" }, fetchImpl: fakeFetch() }), /キーが無い/);
const sent = [];
await readPicksDay({ date: "2026-12-21", env, fetchImpl: async (url, init) => (sent.push(init.headers), { ok: true, status: 200, json: async () => [] }) });
assert.equal(sent[0].apikey, "anon-test");
assert.equal(sent[0].Authorization, "Bearer anon-test");
console.log("verify-page-html-data-render: OK");
