/**
 * verify-race-hint-export.js - 龍神ヒントの集計の元の書き出しが、今の表の列から rows.mjs の読める行を作り、取り直す月を外さない（BOA-1814）
 *
 * PGlite に使う列だけの表を作って SQL を実行する。列の名は docs/db-migration の定義と照らす。本番には接続しない。
 */
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { exportRaces, monthSqls } from "../analysis/race-hint/export.mjs";
import { parseRace } from "../analysis/race-hint/rows.mjs";

const TABLES = {
  kb_archive_boats:
    "race_id text, boat_number int, racer_id int, class text, course int, finish_rank int, start_timing numeric, is_flying bool, is_late_start bool, motor_2rate numeric",
  kb_archive_races:
    "race_id text, wind_direction text, wind_speed int, technique text",
  run_facts:
    "race_id text, boat_number int, racer_id int, racer_class text, course int, finish_rank int, start_timing numeric, is_flying bool, is_late_start bool",
  race_entries: "race_id text, boat_number int, motor_2rate numeric",
  race_conditions: "race_id text, wind_direction text, wind_speed int",
  race_results: "race_id text, winning_technique text",
};

// 表の列は、マイグレーションのどこかにその名がある
const migrations = readdirSync("docs/db-migration")
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(`docs/db-migration/${f}`, "utf8"))
  .join("\n");
const db = new PGlite();
for (const [table, cols] of Object.entries(TABLES)) {
  for (const col of cols.split(", ").map((c) => c.split(" ")[0]))
    assert.match(migrations, new RegExp(`\\b${col}\\b`), `${table}.${col}`);
  await db.exec(`create table ${table} (${cols})`);
}

const OLD = "2025-12-02-01-01";
const NEW = "2025-12-03-01-01";
for (const n of [2, 1]) {
  await db.exec(`
    insert into kb_archive_boats values ('${OLD}',${n},${1000 + n},'A1',${n},${n},${n === 1 ? -0.01 : 0.15},${n === 1},false,30.5);
    insert into run_facts values ('${NEW}',${n},${1000 + n},'B1',${n},${n},0.12,${n === 1},false);
    insert into race_entries values ('${NEW}',${n},41.2);`);
}
await db.exec(`
  insert into kb_archive_races values ('${OLD}','北',3,'逃げ');
  insert into race_conditions values ('${NEW}','南',5);
  insert into race_results values ('${NEW}','まくり');`);

const sqls = monthSqls("2025-12-01", "2026-01-01");
assert.equal(sqls.length, 2, "境の月は2本");
const lines = [];
for (const sql of sqls) lines.push((await db.query(sql)).rows[0].t);
const [past, now] = lines.map(parseRace);
assert.deepEqual(
  [past.id, past.ws, past.kim, past.b.map((b) => b.no), past.b[0].f],
  [OLD, 3, "逃げ", [1, 2], true],
);
assert.deepEqual(
  [now.id, now.ws, now.kim, now.b[0].mo, now.b[0].f, now.b[1].st],
  [NEW, 5, "まくり", 41.2, true, 0.12],
);
assert.equal(monthSqls("2019-04-01", "2019-05-01").length, 1);
assert.equal(monthSqls("2026-01-01", "2026-02-01").length, 1);

// 取得済みの月は飛ばし、終わりの日の月と前の月は取り直す。0レースの月で止める
const dir = mkdtempSync(join(tmpdir(), "race-hint-export-"));
const asked = [];
const run = (sql) => (asked.push(sql), "row");
const log = console.log;
console.log = () => {};
try {
  writeFileSync(`${dir}/2019-04.txt`, "kept\n");
  writeFileSync(`${dir}/2019-05.txt`, "old\n");
  writeFileSync(`${dir}/2019-06.txt`, "old\n");
  exportRaces({ dir, to: "2019-06-10", run, wait: () => {} });
  const read = (m) => readFileSync(`${dir}/${m}.txt`, "utf8");
  assert.deepEqual(["2019-04", "2019-05", "2019-06"].map(read), [
    "kept\n",
    "row\n",
    "row\n",
  ]);
  assert.ok(asked.at(-1).includes("'2019-06-11'"), "終わりの日まで");
  assert.throws(
    () => exportRaces({ dir, to: "2019-07-01", run: () => "", wait: () => {} }),
    /0レース/,
  );
  assert.ok(!existsSync(`${dir}/2019-07.txt`));
} finally {
  console.log = log;
  rmSync(dir, { recursive: true, force: true });
}
console.log("OK: 龍神ヒントの書き出し");
