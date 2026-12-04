// 潮位表（気象庁の推算）の取り込みの Cron（scripts/lib/tideTableJob.js、db-draft §2・§5）の決まりを守る
// - 取るのは今年と翌年の11地点×年だけ。済みは取らず、1起動に11ファイルまで。月の1日は今年、2日は翌年を取り直す
// - 1ファイルは年の日数の行で、地点・年が合う。違えば何も書かない（retry）
// - 翌年の 404 は未公開（pending）で正常、今年の 404・5xx は retry。backfill_progress の done は行の upsert の後だけ
// - 11月30日以降に翌年分が欠けていれば知らせる
// 外部接続なし（取得・書き込みは偽）
import assert from "node:assert/strict";
import {
  planTideFetches, rowsOfTideFile, missingNextYear, importStationYear, runTideTableJob, unitIdOf, STATION_CODES, MAX_FILES_PER_RUN,
} from "../lib/tideTableJob.js";

assert.equal(STATION_CODES.length, 11);
const all = (years) => new Set(years.flatMap((y) => STATION_CODES.map((c) => unitIdOf(y, c))));

// 計画
let p = planTideFetches("2026-12-04", new Set());
assert.equal(p.fetches.length, MAX_FILES_PER_RUN);
assert.ok(p.more, "22件のうち11件だけ、残りは補足の起動へ");
assert.ok(p.fetches.every((f) => f.year === 2026 && !f.refresh));
p = planTideFetches("2026-12-04", all([2026]));
assert.deepEqual([...new Set(p.fetches.map((f) => f.year))], [2027], "今年が済めば翌年");
assert.equal(planTideFetches("2026-12-04", all([2026, 2027])).fetches.length, 0, "全部済みなら0リクエスト");
assert.ok(planTideFetches("2026-12-01", all([2026, 2027])).fetches.every((f) => f.year === 2026 && f.refresh), "1日は今年を取り直す");
assert.ok(planTideFetches("2026-12-02", all([2026, 2027])).fetches.every((f) => f.year === 2027 && f.refresh), "2日は翌年を取り直す");
assert.ok(planTideFetches("2026-12-04", all([2025, 2026, 2027])).fetches.length === 0, "前年は取らない（過去分は CLI）");

// ファイル
const pad3 = (n) => String(n).padStart(3, " ");
const lineOf = (date, code) => {
  const [y, m, d] = date.split("-");
  const ymd = `${y.slice(2)}${String(Number(m)).padStart(2, " ")}${String(Number(d)).padStart(2, " ")}`;
  return `${Array.from({ length: 24 }, (_, h) => pad3(100 + h)).join("")}${ymd}${code}${" 6 0150"}${"9999999".repeat(3)}${"18 0 50"}${"9999999".repeat(3)}`;
};
const fileOf = (year, code, n = null) => {
  const days = [];
  for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
  return days.slice(0, n ?? days.length).map((d) => lineOf(d, code)).join("\n");
};
const rows = rowsOfTideFile(fileOf(2028, "TK"), { year: 2028, code: "TK" });
assert.equal(rows.length, 366, "うるう年は366行");
assert.deepEqual(rows[0].high_times, ["06:00:00"]);
assert.equal(rows[0].tide_date, "2028-01-01");
assert.throws(() => rowsOfTideFile(fileOf(2027, "TK", 300), { year: 2027, code: "TK" }), /行の数/);
assert.throws(() => rowsOfTideFile(fileOf(2027, "MI"), { year: 2027, code: "TK" }), /地点か年が違う/);

// 翌年の欠けの知らせ
assert.deepEqual(missingNextYear("2026-11-29", new Set()), []);
assert.equal(missingNextYear("2026-11-30", all([2026])).length, 11);
assert.deepEqual(missingNextYear("2026-12-15", all([2026, 2027])), []);
assert.deepEqual(missingNextYear("2027-01-05", new Set()), [], "1月は知らせない（その年の分は今年の取り込みが見る）");

// 1単位の取り込み
const resp = (status, text = "") => ({ status, ok: status >= 200 && status < 300, text: async () => text });
const upserts = [];
const fakeUpsert = async (_c, table, r) => { upserts.push({ table, n: r.length }); return { written: r.length }; };
const unit = { year: 2027, code: "TK" };
assert.deepEqual(await importStationYear(unit, { fetch: async () => resp(404), live: true, isCurrentYear: false, upsert: fakeUpsert }), { status: "pending", httpStatus: 404, error: "未公開" });
assert.equal((await importStationYear(unit, { fetch: async () => resp(404), live: true, isCurrentYear: true, upsert: fakeUpsert })).status, "retry", "今年の 404 は異常");
assert.equal((await importStationYear(unit, { fetch: async () => resp(503), live: true, isCurrentYear: false, upsert: fakeUpsert })).status, "retry");
assert.match((await importStationYear(unit, { fetch: async () => resp(200, "abc"), live: true, isCurrentYear: false, upsert: fakeUpsert })).error, /書式の違い/);
assert.equal(upserts.length, 0, "失敗では書かない");
assert.deepEqual(await importStationYear(unit, { fetch: async () => resp(200, fileOf(2027, "TK")), live: false, isCurrentYear: false, upsert: fakeUpsert }), { status: "parsed", httpStatus: 200, rows: 365, written: 0 });
assert.equal(upserts.length, 0, "shadow は書かない");
assert.equal((await importStationYear(unit, { fetch: async () => resp(200, fileOf(2027, "TK")), live: true, isCurrentYear: false, upsert: fakeUpsert })).status, "done");
assert.deepEqual(upserts, [{ table: "tide_station_daily", n: 365 }]);
const failUpsert = async () => ({ written: 0, error: { message: "boom" } });
assert.equal((await importStationYear(unit, { fetch: async () => resp(200, fileOf(2027, "TK")), live: true, isCurrentYear: false, upsert: failUpsert })).status, "retry", "書けなければ done にしない");

// 1起動（偽の client）: 今年は済み、翌年は東京だけ公開、ほかは未公開。done は upsert の後だけ書かれる
const progress = [];
const order = [];
const client = {
  from: (table) => ({
    select: () => ({ eq: () => ({ in: async () => ({ data: [...all([2026])].map((u) => ({ unit_id: u, status: "done" })), error: null }) }) }),
    upsert: async (row) => { order.push(`progress:${row.unit_id}:${row.status}`); progress.push(row); return { error: null }; },
    table,
  }),
};
const upsert2 = async (_c, _t, r) => { order.push(`rows:${r[0].station_code}`); return { written: r.length }; };
const ctx = {
  targetDate: "2026-12-04", mode: "live", client, now: () => new Date("2026-12-03T20:30:00Z"), shouldStop: () => false,
  politeFetch: async (url) => (url.endsWith("/2027/TK.txt") ? resp(200, fileOf(2027, "TK")) : resp(404)),
};
const out = await runTideTableJob(ctx, { upsert: upsert2 });
assert.equal(out.rowsWritten, 365);
assert.ok(!out.incomplete, "未公開は失敗でない");
assert.deepEqual(order.slice(0, 2), ["rows:TK", "progress:2027-01-01|TK:done"], "行を書いてから done");
assert.equal(progress.filter((r) => r.status === "pending" && r.http_status === 404).length, 10);
assert.ok(progress.every((r) => r.source === "jma_tide" && r.target_date === "2027-01-01" && r.last_attempt_at));
assert.equal(out.report.alerts[0].key, "tide_next_year:2027", "11月30日以降で翌年が10地点欠け");
const shadow = await runTideTableJob({ ...ctx, mode: "shadow" }, { upsert: upsert2 });
assert.equal(shadow.rowsWritten, 0);

console.log("verify-tide-table-job: OK");
