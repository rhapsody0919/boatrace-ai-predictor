#!/usr/bin/env node
// 金の枠の効き目を本番の DB の中で集計する SQL（scripts/analysis/gold-best-of-six/in-db-summary.sql）が、金の艇の k/n・展示ST の F の除外・前の走の窓を数えることを、PGlite の小さな表で確かめる
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SQL = fs.readFileSync(path.join(ROOT, "scripts/analysis/gold-best-of-six/in-db-summary.sql"), "utf8");
let PGlite;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
} catch (e) {
  console.error(`@electric-sql/pglite を読み込めません: ${e.message}`);
  process.exit(1);
}
const db = new PGlite();
await db.exec(`
CREATE TABLE races (race_id varchar(20) PRIMARY KEY, race_date date, venue_code smallint, race_number smallint);
CREATE TABLE race_results (race_id varchar(20), rank1 smallint, rank2 smallint, rank3 smallint, is_cancelled boolean, is_no_race boolean);
CREATE TABLE race_series (venue_code smallint, start_date date, end_date date);
CREATE TABLE race_entries (race_id varchar(20), boat_number smallint, racer_id integer, grade text, global_3rate numeric(5,2), motor_number smallint);
CREATE TABLE exhibition_data (race_id varchar(20), boat_number smallint, start_timing numeric(4,2), start_flag text, is_absent boolean);
CREATE TABLE race_start_timings (race_id varchar(20), boat_number smallint, start_timing numeric(4,3), is_flying boolean, entry_course smallint);
CREATE TABLE race_original_exhibition_values (race_id varchar(20), boat_number smallint, kind text, value numeric(5,2));
CREATE TABLE racer_period_stats (racer_id integer, period_year smallint, period_no smallint, avg_st numeric(3,2));
CREATE TABLE motor_pretest_stats (race_date date, venue_code smallint, racer_id integer, motor_number smallint, pretest_time numeric(4,2));
CREATE TABLE venue_motor_stats (venue_code smallint, motor_number smallint, scraped_date date, final_count smallint, championship_count smallint);
CREATE TABLE venue_motor_start_dates (venue_code smallint, start_date date);
CREATE TABLE st_course_baseline (course smallint, grade text, stable_rate numeric(5,2));
`);
// 3日・1日1レース（ST安定度はデータの始まり＋90日から測るので4月）。全国3連率の金は2号艇（1着は1日目と3日目）。
// 展示ST の最速は3号艇だが F なので、金は4号艇（1着なし）。1日目の6号艇は欠場で外す
const winners = { "2026-04-06": [2, 1, 3], "2026-04-07": [3, 2, 1], "2026-04-08": [2, 3, 1] };
for (const [d, [a, b, c]] of Object.entries(winners)) {
  const id = `${d}-01-01`;
  await db.query("INSERT INTO races VALUES ($1, $2, 1, 1)", [id, d]);
  await db.query("INSERT INTO race_results VALUES ($1, $2, $3, $4, false, false)", [id, a, b, c]);
  for (let k = 1; k <= 6; k++) {
    await db.query("INSERT INTO race_entries VALUES ($1, $2, $3, 'B1', $4, $2)", [id, k, 4000 + k, k === 2 ? 60 : 30 + k]);
    const st = k === 3 ? 0.05 : k === 4 ? 0.08 : 0.1 + k / 100;
    await db.query("INSERT INTO exhibition_data VALUES ($1, $2, $3, $4, $5)", [id, k, st, k === 3 ? "F" : null, d === "2026-04-06" && k === 6]);
    await db.query("INSERT INTO race_start_timings VALUES ($1, $2, $3, false, $2)", [id, k, 0.1 + k / 100]);
  }
}
const { rows } = await db.query(SQL);
const get = (ind, scope) => rows.find((r) => r.ind === ind && r.scope === scope);
let failed = 0;
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "OK" : "NG"} ${name}${ok ? "" : `: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`}`);
};
const g3 = get("global_3rate", "all");
check("全国3連率: 金の艇は3艇で1着2・他の艇は欠場を除く14艇で1着1", [g3?.gold_n, g3?.gold_k1, g3?.other_n, g3?.other_k1].map(Number), [3, 2, 14, 1]);
check("全国3連率: 金の艇の艇番の期待は 66.7%、差は 0、1号艇の割合は 0", [g3?.gold_exp1_pct, g3?.excess1_pt, g3?.boat1_share].map(Number), [66.7, 0, 0]);
const ex = get("ex_st", "all");
check("展示ST: F の3号艇を比べず、金は4号艇（1着0）", [ex?.gold_n, ex?.gold_k1].map(Number), [3, 0]);
check("展示ST: 値のある艇の期待（4号艇は0%）に対する差は 0、金の日が30未満なので区間は無い", [Number(ex?.excess1v_pt), ex?.ci1v_lo], [0, null]);
check("ST安定度: 前の日の走がある2日目と3日目だけに値がある", Number(get("st_stab", "all")?.races), 2);
check("範囲: all・h1・h2・会場の4つ", rows.filter((r) => r.ind === "global_3rate").map((r) => r.scope), ["all", "h1", "h2", "v01"]);
check("値の無い指標は行に出ない", rows.some((r) => r.ind === "ox_lap"), false);
await db.close();
if (failed) process.exit(1);
