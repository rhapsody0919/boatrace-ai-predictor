#!/usr/bin/env node
/**
 * ボット向け /today の開催数と注目レースに当日の races の今の締切・中止が当たり、その読みの失敗では朝の値の 200 を返すことを守る。
 *
 * 材料は合成。fetch を差し替え、ネットワークに繋がない（api/bot-page/today.js の入口から呼ぶので、読みの配線も確かめる）。
 */
import assert from "node:assert/strict";

process.env.VITE_SUPABASE_URL = "https://example.supabase.co";
process.env.VITE_SUPABASE_ANON_KEY = "anon-test";

const realNow = Date.now;
const DATE = new Date(realNow() + 9 * 3600e3).toISOString().slice(0, 10);
Date.now = () => Date.parse(`${DATE}T08:00:00+09:00`);

const pad = (n) => String(n).padStart(2, "0");
const id = (v, n) => `${DATE}-${pad(v)}-${pad(n)}`;
// [会場, R, 朝の締切, 割合, 今の締切, 中止の印, 1着]
const TABLE = [
  [1, 3, "11:00:00", 80, "11:00:00", "confirmed", null], // 朝の値ならこれが注目レース
  [2, 5, "15:00:00", 70, "15:03:00", "tentative", null],
  [2, 6, "16:00:00", 60, "16:00:00", "confirmed", 1], // 結果があるので中止にしない
];
const races = TABLE.map(([v, n, start_time, pct]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time, pct, n: 12000, level: "high", round: "other" }));
const day = {
  generated_at: `${DATE}T05:30:00+09:00`, venue_count: 2, race_count: 3, window_start: null, window_end: null, window_days: 362,
  notes: { inCaution: { version: 1, through: null, basePct: 45, racesTotal: 3, counted: 3, races } },
};
const liveRows = TABLE.map(([v, n, , , start_time, cancellation_status, rank1]) => ({
  race_id: id(v, n), venue_code: v, race_number: n, start_time, cancellation_status, race_grade: null, race_conditions: null, race_results: rank1 && { rank1 },
}));

let racesReply = null;
const calls = [];
globalThis.fetch = async (input) => {
  const url = String(input);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.includes("/morning_digest_days?")) return json([day]);
  if (url.includes("/morning_digest_rows?")) return json([]);
  if (url.includes("/rest/v1/races?")) {
    calls.push(url);
    return racesReply(json);
  }
  throw new Error(`想定外の通信: ${url}`);
};
const { default: handler, config } = await import("../../api/bot-page/today.js");
assert.equal(config.maxDuration, 15, "読みを足しても関数の上限は15秒のまま（読みの時間切れは api/_lib で8秒・3秒）");

async function open(reply) {
  racesReply = reply;
  const res = { setHeader() {}, end(body) { this.body = body; } };
  await handler({ method: "GET" }, res);
  const featured = res.body.split("<h2>今日の注目レース</h2>")[1]?.split("</section>")[0] ?? "";
  return { status: res.statusCode, body: res.body, featured };
}
const MORNING = `/race/${id(1, 3)}`;

const ok = await open((json) => json(liveRows));
assert.equal(ok.status, 200);
assert.equal(calls.length, 1, "当日の races の読みは1本");
assert.ok(ok.featured.includes(`/race/${id(2, 5)}`), "中止が確定したレースを注目にせず、中止の疑いは残す");
assert.ok(ok.featured.includes("締切 15:03"), "注目レースの締切は今の値");
assert.ok(ok.body.includes("1会場 2レース"), "開催数は中止が確定したレースを除く（結果のあるレースは数える）");

const errorLog = console.error;
const logged = [];
console.error = (...args) => logged.push(args.join(" "));
const failures = {
  "HTTP 500": (json) => json({ message: "boom" }, 500),
  "時間切れ": () => { throw new DOMException("timeout", "TimeoutError"); },
  "配列でない": (json) => json({}),
  "0件": (json) => json([]),
};
for (const [name, reply] of Object.entries(failures)) {
  const res = await open(reply);
  assert.equal(res.status, 200, `${name}: 200 のまま`);
  assert.ok(res.featured.includes(MORNING) && res.featured.includes("締切 11:00"), `${name}: 注目レースは朝の値`);
  assert.ok(res.body.includes("2会場 3レース"), `${name}: 開催数は朝の値`);
}
console.error = errorLog;
assert.equal(logged.filter((l) => l.includes("今の締切と中止が読めない")).length, 3, "読みの失敗は記録に残す");

console.log("✅ verify-bot-today-live-races: すべて通過");
