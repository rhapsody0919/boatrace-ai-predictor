// 潮位表の過去分の CLI（scripts/maintenance/tide-table-backfill.js）が、2019〜前年だけを取り、今年以降（Cron の持ち分）を拒むことを守る
// - 既定は 2019〜今年の前の年。今年以降・2019 より前・知らない地点・知らないオプションは throw
// - 済みの地点×年は取らない（--force のときだけ取り直し、refresh の印を付ける）
// 外部接続なし（引数と計画の純関数だけ）
import assert from "node:assert/strict";
import { parseArgs, unitsToFetch, FIRST_YEAR } from "./tide-table-backfill.js";
// 単位の名前（backfill_progress の unit_id）と地点の数は、ジョブの側の試験（verify-tide-table-job.js）が守る。ここでは値を直に書く
const unitIdOf = (year, code) => `${year}-01-01|${code}`;
const STATIONS = 11;

const d = parseArgs([], 2026);
assert.deepEqual(d, { apply: false, from: FIRST_YEAR, to: 2025, station: null, force: false });
assert.equal(parseArgs(["--apply", "--from=2020", "--to=2021", "--station=TK"], 2026).station, "TK");
assert.throws(() => parseArgs(["--to=2026"], 2026), /Cron の持ち分/, "今年は Cron");
assert.throws(() => parseArgs(["--from=2018"], 2026), /2019/);
assert.throws(() => parseArgs(["--from=2022", "--to=2021"], 2026), /始まり ≤ 終わり/);
assert.throws(() => parseArgs(["--station=ZZ"], 2026), /知らない地点/);
assert.throws(() => parseArgs(["--yes"], 2026), /知らないオプション/);
assert.throws(() => parseArgs(["--from=abc"], 2026), /年/);

const opts = parseArgs(["--from=2024", "--to=2025"], 2026);
assert.equal(unitsToFetch(opts, new Set()).length, 2 * STATIONS);
const done = new Set([unitIdOf(2024, "TK"), unitIdOf(2025, "MI")]);
const u = unitsToFetch(opts, done);
assert.equal(u.length, 2 * STATIONS - 2, "済みは取らない");
assert.ok(!u.some((x) => (x.year === 2024 && x.code === "TK") || (x.year === 2025 && x.code === "MI")));
const f = unitsToFetch({ ...opts, force: true }, done);
assert.equal(f.length, 2 * STATIONS, "--force は全部");
assert.equal(f.filter((x) => x.refresh).length, 2, "済みの分は取り直しの印");
assert.deepEqual(unitsToFetch({ ...opts, station: "QF" }, new Set()).map((x) => `${x.year}${x.code}`), ["2024QF", "2025QF"]);

console.log("verify-tide-table-backfill: OK");
