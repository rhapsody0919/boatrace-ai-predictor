#!/usr/bin/env node
/**
 * 朝の AI予想が0件でも races があれば、生の HTML の本文（/today・会場）に画面が出している物が出ること、予想のある時間の本文と読みは変わらないことを守る。
 * 関数の入口を (req, res) で直に呼ぶ。races の読みの失敗・0件は元の本文、予想が入ったら札の指紋が替わる。DB・ネットワークは使わない（fetch を差し替える）。
 */
import assert from "node:assert/strict";
import { createPageHtmlHandler } from "../../api/_lib/pageHtml.js";
import { decidePurge, inputsFingerprint } from "../lib/pageHtmlPurge.js";

const shell = '<!doctype html><html lang="ja"><head><title>見本</title></head><body>\n    <div id="root"></div>\n  </body></html>';
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test", PAGE_HTML_ENABLED: "1" };
const EARLY = Date.parse("2026-12-27T23:59:00Z"); // JST 12/28 08:59
const LATE = Date.parse("2026-12-28T00:00:00Z"); // JST 12/28 09:00（画面の PREDICTION_READY_HHMM）

const race = (venue, n, extra = {}) => ({
  race_id: `2026-12-28-${String(venue).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
  venue_code: venue,
  race_number: n,
  start_time: `${String(8 + n).padStart(2, "0")}:47:00`,
  cancellation_status: null,
  race_grade: "G1",
  race_conditions: { race_title: "年末特選" },
  race_results: null,
  ...extra,
});
const RACES = [race(2, 3), race(2, 1, { cancellation_status: "confirmed" }), race(2, 2, { start_time: null }), race(5, 1)];

const fetchFor = ({ predicted = [], races = RACES, fail = null, reads }) => async (url) => {
  const u = decodeURIComponent(String(url));
  const ok = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => body });
  if (u.endsWith("/index.html")) return ok(shell);
  if (u.includes("/api/page-head/")) return ok(JSON.stringify({ v: 1, kind: "venue", title: "会場", description: "説明", canonical: "https://www.boat-ai.jp/venue/2", jsonLd: [] }));
  if (u.includes("/outer_alert_predictions")) return ok(predicted.map((r) => ({ race_id: r.race_id, p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] })));
  if (u.includes("/races?") && u.includes("race_id=in.")) return ok(predicted);
  if (u.includes("/races?")) {
    reads.push(u);
    return fail ? { ok: false, status: 500 } : ok(races);
  }
  return ok([]);
};

async function call(kind, { now = EARLY, venueCode = 2, ...options } = {}) {
  const reads = [];
  const logs = [];
  const url = kind === "venue" ? `/venue/${venueCode}` : `/api/page-html/${kind}`;
  const handler = createPageHtmlHandler(kind, { fetchImpl: fetchFor({ ...options, reads }), env, now: () => now, log: (l) => logs.push(l) });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method: "GET", url, headers: { host: "www.boat-ai.jp" } }, res);
  const raw = /<div id="root">(.*)<\/div>\n/s.exec(res.body)?.[1] ?? "";
  return { raw, text: raw.replace(/<[^>]+>/g, " "), reads, logs };
}

const venue = await call("venue");
assert.equal(venue.reads.length, 1, "races の読みは1回");
assert.deepEqual(
  [...venue.raw.matchAll(/<li><a href="(\/race\/[^"]+)">([^<]*)<\/a><\/li>/g)].map((m) => [m[1], m[2]]),
  [["/race/2026-12-28-02-01", "1R 中止"], ["/race/2026-12-28-02-02", "2R"], ["/race/2026-12-28-02-03", "3R 締切予定時刻 11:47"]],
  "R の順・中止・時刻なし",
);
for (const s of ["<h2>G1 年末特選</h2>", "戸田のコース別成績と特徴（直近1年）", "ボートレース戸田の出走表・結果・データ", '<a href="/">'])
  assert.ok(venue.raw.includes(s), s);
assert.ok(!venue.text.includes("開催はありません"));

const today = await call("today");
assert.equal(today.reads.length, 1);
assert.ok(today.raw.includes("<p>12月28日（月）</p>") && today.text.includes("今日の予想は朝（8時ごろ）に出ます。"));
assert.ok(!today.raw.includes('href="/venue/') && !today.raw.includes('href="/race/'), "/today の画面に無い一覧は置かない");
assert.ok((await call("today", { now: LATE })).text.includes("今日の AI予想が出ているレースはありません。"), "9時からは画面と同じ別の文");

// 予想がある時間: /today と会場（その会場の予想あり）は races の全場を読まず、朝の節を足さない
const predicted = [{ ...race(2, 1), start_time: "09:47:00" }];
for (const kind of ["today", "venue"]) {
  const r = await call(kind, { predicted });
  assert.equal(r.reads.length, 0, `${kind}: 読みを足さない`);
  assert.ok(r.raw.includes("data-raw-body") && !/締切予定時刻|朝（8時ごろ）|12月28日|コース別成績/.test(r.text), `${kind}: 本文を足さない`);
}
// ほかの会場だけ予想がある: この会場の本文は足さない（全場0件のときだけ）
const other = await call("venue", { predicted, venueCode: 5 });
assert.equal(other.reads.length, 1);
assert.ok(!/締切予定時刻|開催はありません/.test(other.text));

// races が0件・読めないときは元の本文のまま
for (const kind of ["today", "venue"]) {
  const bare = await call(kind, { races: [] });
  assert.ok(bare.raw.includes("data-raw-body") && !bare.raw.includes("<section>"), `${kind}: races 0件`);
  const failed = await call(kind, { fail: true });
  assert.equal(failed.raw, bare.raw, `${kind}: 元の本文`);
  assert.equal(failed.logs.length, 1);
}

// 予想が入ると札の指紋が替わり、朝の本文を捨てる
const inputs = { date: "2026-12-28", cancelledIds: [], absentIds: [], venues: [2, 5] };
const before = inputsFingerprint({ ...inputs, predictions: [] });
const after = inputsFingerprint({ ...inputs, predictions: [{ generated_at: "2026-12-27T22:43:00Z" }] });
assert.deepEqual(decidePurge({ prev: { fp: before, deploy: "d" }, fingerprint: after, deploymentId: "d" }), { purge: true, reason: "inputs" });
console.log("verify-page-html-races: OK");
