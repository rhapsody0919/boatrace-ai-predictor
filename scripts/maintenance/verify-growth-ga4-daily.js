/**
 * GA4 の日次の取り込み（scripts/lib/growth/ga4DailyStore.js・scripts/growth/collect-ga4-daily.js）の行の形・その他の引き算・消す条件・ログに数字が出ないことを守る
 *
 * ネットワーク・DB には触れない（API と DB の口を差し替える）。
 * 守る物:
 *   - 要求の名前が重ならず、ga4_daily.json と同じ系列（pv_total・pv:型・landing:型）を全部含む
 *   - 行の列の集合が全行で同じ（PostgREST のバルク upsert で欠けた列が NULL で上書きされない）・日付だけの系列の channel が NULL でない
 *   - その他 = pv_total − ja 以外 − 6つの型（date × channel ごと）。負は作らない
 *   - GA4 が処理済みの日（site の行がある日）だけ古い行を消す
 *   - ログに数字の値が出ない（公開のリポジトリの Actions）
 */
import assert from "node:assert/strict";
import { PAGE_TYPES } from "../lib/growth/ga4Daily.js";
import {
  DAILY_WINDOW,
  NO_CHANNEL,
  datesOf,
  fetchRange,
  otherRows,
  planDay,
  storeQueries,
  toRows,
  writeRange,
} from "../lib/growth/ga4DailyStore.js";
import { parseArgs } from "../growth/collect-ga4-daily.js";

const T = "2026-12-01T01:00:00.000Z";

// 要求
const qs = storeQueries("www.boat-ai.jp");
const names = qs.map((q) => q.name);
assert.equal(new Set(names).size, names.length, "要求の名前が重ならない");
for (const n of ["site", "channel", "pv_total", "pv_non_ja", "landing_total", ...PAGE_TYPES.flatMap((t) => [`pv:${t.name}`, `landing:${t.name}`])]) {
  assert.ok(names.includes(n), `要求に ${n} がある`);
}
for (const q of qs) assert.match(JSON.stringify(q.dimensionFilter), /hostName/, `${q.name} は hostName で絞る`);

// 行の形
const site = qs.find((q) => q.name === "site");
const pvTop = qs.find((q) => q.name === "pv:トップ");
const mv = (...v) => v.map((value) => ({ value: String(value) }));
const siteRows = toRows(site, [{ dimensionValues: mv("20261130"), metricValues: mv(987001, 987002, 987003, 987004) }], T);
const topRows = toRows(pvTop, [{ dimensionValues: mv("20261130", "Organic Search"), metricValues: mv(987005) }], T);
const cols = Object.keys(siteRows[0]).sort();
assert.deepEqual(cols, ["active_users", "channel", "date", "fetched_at", "new_users", "page_views", "series", "sessions"]);
assert.deepEqual(Object.keys(topRows[0]).sort(), cols, "系列が違っても列の集合が同じ");
assert.equal(siteRows[0].date, "2026-11-30");
assert.equal(siteRows[0].channel, NO_CHANNEL, "日付だけの系列の channel は NULL にしない");
assert.equal(topRows[0].channel, "Organic Search");
assert.equal(topRows[0].sessions, null, "取っていない指標は NULL（0 にしない）");
assert.equal(siteRows[0].new_users, 987004);

// その他
const pv = (series, ch, v) => ({ date: "2026-11-30", series, channel: ch, page_views: v, sessions: null, active_users: null, new_users: null, fetched_at: T });
const base = [pv("pv_total", "A", 100), pv("pv_non_ja", "A", 5), ...PAGE_TYPES.map((t) => pv(`pv:${t.name}`, "A", 10)), pv("pv_total", "B", 3), pv("pv:トップ", "B", 4)];
const other = otherRows(base, T);
assert.deepEqual(other.rows.map((r) => [r.channel, r.series, r.page_views]), [["A", "pv:その他", 35]]);
assert.equal(other.negative, 1, "負の組は作らず数える");
assert.deepEqual(Object.keys(other.rows[0]).sort(), cols);

// 消す条件
const old = [{ ...pv("pv:記事", "Referral", 2) }];
const seen = new Set(["site", "pv:トップ", "pv:記事"]);
assert.equal(planDay(old, topRows, seen).stale.length, 0, "site の行が無い日（処理前）は消さない");
assert.deepEqual(planDay(old, [...siteRows, ...topRows], seen).stale, [{ date: "2026-11-30", series: "pv:記事", channel: "Referral" }]);
assert.equal(planDay(old, [...siteRows, ...topRows], new Set(["site", "pv:トップ"])).stale.length, 0, "範囲で空だった系列（pv:記事）は消さない");
assert.equal(planDay(siteRows, siteRows, seen).toWrite.length, 0, "変わらない行は書かない");
assert.throws(() => toRows(site, [{ dimensionValues: mv("20261130"), metricValues: mv(1, 2, 3) }], T), /数でない/, "欠けた値を NULL にしない");

// 引数
assert.deepEqual(parseArgs([]), { ...DAILY_WINDOW, dryRun: false });
assert.deepEqual(parseArgs(["--from", "2025-12-21", "--to", "2026-11-30", "--dry-run"]), { from: "2025-12-21", to: "2026-11-30", dryRun: true });
assert.throws(() => parseArgs(["--from", "2025-12-21"]), /両方/);
assert.throws(() => parseArgs(["--from", "2026-12-02", "--to", "2026-12-01"]), /from/);

// 取得から書き込みまで（API と DB を差し替える）。ログに数字の値が出ない
const fakeApi = {
  properties: {
    runReport: async ({ requestBody }) => {
      const dims = requestBody.dimensions.length;
      const row = (d) => ({ dimensionValues: mv("20261130", "Organic Search").slice(0, dims), metricValues: mv(...requestBody.metrics.map(() => d)) });
      return { data: { rows: [row(987100)], rowCount: 1 } };
    },
  },
};
const got = await fetchRange(fakeApi, "1", "www.boat-ai.jp", "2026-11-30", "2026-11-30", T);
assert.deepEqual(datesOf(got.rows), ["2026-11-30"]);
assert.equal(got.rows.filter((r) => r.series === "site").length, 1);
const logs = [];
const upserted = [];
await writeRange(
  { readExisting: async () => [], upsert: async (_d, rows) => upserted.push(...rows), deleteRows: async () => {} },
  datesOf(got.rows),
  got.rows,
  (l) => logs.push(l),
);
assert.equal(upserted.length, got.rows.length);
assert.ok(logs.length > 0 && logs.every((l) => !/987\d{3}/.test(l)), "ログに数字の値を出さない");

console.log("verify-growth-ga4-daily: OK");
