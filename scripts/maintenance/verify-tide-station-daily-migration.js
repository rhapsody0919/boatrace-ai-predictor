// マイグレーション 224（潮位の表 tide_station_daily）が、superuser でない役で2回当てられ、形の崩れた毎時の配列・満潮干潮の数の食い違いを拒み、anon は読めるが書けないことを守る（docs/design/data-gaps/db-draft.md §2 M3）
//   - NOSUPERUSER の役で1つのトランザクションずつ2回当てて落ちない（冪等）
//   - hourly_cm は 24 個・1次元・下限1・NULL なしだけ入る。満潮・干潮の時刻と値の数の違い、5回目、未知の source、地点記号の形の違いは拒まれる
//   - RLS が有効で、anon・authenticated は SELECT できるが INSERT は permission denied（既定の権限で ALL が付いても REVOKE で外れる）
//   - service_role は書き手の upsert（ON CONFLICT (station_code, tide_date) DO UPDATE）で書け、1地点1日1行のまま
//   - db-apply の検査（inspectMigration）で拒否が無い
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { TIDE_STATION_DAILY_MIGRATION_SQL as SQL_224 } from "./verifyData/tide-station-daily-migration-file.js";

const ROLES =
  "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE applier NOSUPERUSER;" +
  " GRANT CREATE, USAGE ON SCHEMA public TO applier; GRANT anon, authenticated, service_role TO applier;" +
  " GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;" +
  // 本番の既定に似せる: 076 より前の Supabase は anon・authenticated に ALL を付けていた。service_role は今も ALL
  " ALTER DEFAULT PRIVILEGES FOR ROLE applier IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;";
const applyAs = (db, sql) => db.exec(`BEGIN; SET LOCAL ROLE applier; ${sql} COMMIT;`);
const rejects = async (db, q, p = []) => {
  try {
    await db.query(q, p);
    return false;
  } catch {
    return true;
  }
};
/** 役を切り替えて1文を流し、permission denied で落ちたかを返す */
const deniedAs = async (db, role, q) => {
  await db.exec(`SET ROLE ${role}`);
  try {
    await db.query(q);
    return false;
  } catch (e) {
    assert.match(String(e?.message), /permission denied/, `${role} のエラーは権限の拒否であること: ${e?.message}`);
    return true;
  } finally {
    await db.exec("RESET ROLE");
  }
};
const HOURS = Array.from({ length: 24 }, (_, h) => 100 + h);
const INSERT =
  "INSERT INTO tide_station_daily(station_code, tide_date, hourly_cm, high_times, high_cm, low_times, low_cm, source) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)";
const row = (over = {}) => {
  const r = { st: "TK", d: "2025-06-01", h: HOURS, ht: ["05:12:00", "17:40:00"], hc: [180, 175], lt: ["11:30:00"], lc: [20], src: "jma_suisan", ...over };
  return [r.st, r.d, r.h, r.ht, r.hc, r.lt, r.lc, r.src];
};

async function fresh() {
  const db = new PGlite();
  await db.exec(ROLES);
  await applyAs(db, SQL_224);
  return db;
}

test("db-apply の検査で拒否が無い", () => {
  assert.deepEqual(inspectMigration(SQL_224).rejections, []);
});

test("superuser でない役で2回当てて落ちない", async () => {
  const db = await fresh();
  await applyAs(db, SQL_224);
  const cols = await db.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'tide_station_daily' ORDER BY ordinal_position",
  );
  assert.deepEqual(cols.rows.map((r) => r.column_name), [
    "station_code", "tide_date", "hourly_cm", "high_times", "high_cm", "low_times", "low_cm", "source", "fetched_at",
  ]);
});

test("形の正しい行は入り、崩れた行は拒まれる", async () => {
  const db = await fresh();
  await db.query(INSERT, row());
  await db.query(INSERT, row({ d: "2025-06-02", ht: [], hc: [], lt: [], lc: [] }));
  const bad = {
    "23 個": { h: HOURS.slice(0, 23) },
    "25 個": { h: [...HOURS, 1] },
    "NULL を含む": { h: [...HOURS.slice(0, 23), null] },
    "満潮の時刻と値の数の違い": { ht: ["05:00:00"], hc: [180, 170] },
    "干潮の時刻と値の数の違い": { lt: ["11:00:00", "23:00:00"], lc: [20] },
    "5回目の満潮": { ht: ["01:00:00", "02:00:00", "03:00:00", "04:00:00", "05:00:00"], hc: [1, 2, 3, 4, 5] },
    "未知の source": { src: "jma_obs" },
    "地点記号の形": { st: "tk" },
    "地点記号の長さ": { st: "TKY" },
    "主キーの重なり": {},
  };
  for (const [name, over] of Object.entries(bad)) {
    assert.ok(await rejects(db, INSERT, row({ d: name === "主キーの重なり" ? "2025-06-01" : "2025-07-01", ...over })), name);
  }
  // 2次元・下限が 0 の配列は、パラメータでなく文の中の配列の文字で確かめる
  const lit = (h) =>
    `INSERT INTO tide_station_daily(station_code, tide_date, hourly_cm, source) VALUES ('TK', '2025-08-01', ${h}, 'jma_suisan')`;
  assert.ok(await rejects(db, lit(`'[0:23]={${HOURS.join(",")}}'::smallint[]`)), "下限が 0");
  assert.ok(await rejects(db, lit(`'{{${HOURS.slice(0, 12).join(",")}},{${HOURS.slice(12).join(",")}}}'::smallint[]`)), "2次元");
  const n = await db.query("SELECT count(*)::int AS n FROM tide_station_daily");
  assert.equal(n.rows[0].n, 2);
});

test("RLS が有効で、anon・authenticated は読めるが書けない（既定の権限で ALL が付いても）", async () => {
  const db = await fresh();
  await db.query(INSERT, row());
  const rls = await db.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'tide_station_daily'");
  assert.equal(rls.rows[0].relrowsecurity, true);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    const got = await db.query("SELECT station_code, tide_date::text AS d FROM tide_station_daily");
    await db.exec("RESET ROLE");
    assert.deepEqual(got.rows, [{ station_code: "TK", d: "2025-06-01" }], `${role} の SELECT`);
    assert.ok(
      await deniedAs(db, role, "INSERT INTO tide_station_daily(station_code, tide_date, hourly_cm, source) VALUES ('KM', '2025-06-01', '{1}', 'jma_suisan')"),
      `${role} の INSERT`,
    );
    assert.ok(await deniedAs(db, role, "DELETE FROM tide_station_daily"), `${role} の DELETE`);
  }
});

test("service_role は書き手の upsert で書け、1地点1日1行のまま", async () => {
  const db = await fresh();
  await db.exec("SET ROLE service_role");
  const upsert = (cm) =>
    db.query(
      `${INSERT} ON CONFLICT (station_code, tide_date) DO UPDATE SET hourly_cm = EXCLUDED.hourly_cm, high_times = EXCLUDED.high_times, high_cm = EXCLUDED.high_cm, low_times = EXCLUDED.low_times, low_cm = EXCLUDED.low_cm, fetched_at = now()`,
      row({ hc: [cm, 175] }),
    );
  await upsert(180);
  await upsert(181);
  const rows = (await db.query("SELECT station_code, high_cm FROM tide_station_daily")).rows;
  await db.exec("RESET ROLE");
  assert.deepEqual(rows, [{ station_code: "TK", high_cm: [181, 175] }]);
});
