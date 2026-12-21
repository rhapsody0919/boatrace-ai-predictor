// 日ごとの数の表と数え直し・読み手（マイグレーション 233、docs/design/waku-national-window/db-draft.md）の再現テスト。
// PGlite に本番と同じ形の縮約の表（races・race_results、RLS 有効・匿名に SELECT）を作り、233 を当てて確かめる。外部接続なし。
//   - compute_course_daily_counts: 日×会場×コース／枠番の数。中止・不成立・着順なし・実進入コースなしを除く。再実行で書く行は 0
//   - get_course_rate_baseline・get_waku_nari_baseline: 窓は [レースの日−730日, レースの日)。anon が呼べる。compute は anon が呼べない
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const db = new PGlite();
const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILE = readdirSync(DIR).filter((f) => /^233_.+\.sql$/.test(f));
const migration = readFileSync(
  new URL(FILE[0] ?? "233_missing.sql", DIR),
  "utf8",
);

let seq = 0;
/** 1レース。courses は艇番1〜6の実進入コース、r は [rank1, rank2, rank3] */
async function race(date, venue, courses, r, extra = {}) {
  seq += 1;
  const id = `${date}-${venue}-${seq}`;
  await db.query(
    "INSERT INTO races(race_id, race_date, venue_code, cancellation_status) VALUES ($1,$2,$3,$4)",
    [id, date, venue, extra.cancellation ?? null],
  );
  await db.query(
    `INSERT INTO race_results(race_id, rank1, rank2, rank3, race_status,
       actual_course_1, actual_course_2, actual_course_3, actual_course_4, actual_course_5, actual_course_6)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, ...r, extra.status ?? "normal", ...courses],
  );
  return id;
}
const NARI = [1, 2, 3, 4, 5, 6];

/** role を付けて1文を呼び、1行目の r を返す */
async function call(sql, args, role = null) {
  if (role) await db.exec(`SET ROLE ${role}`);
  try {
    const { rows } = await db.query(`SELECT ${sql} AS r`, args);
    return rows[0].r;
  } finally {
    if (role) await db.exec("RESET ROLE");
  }
}
const compute = (from, to, role = null) =>
  call(
    "public.compute_course_daily_counts($1::date, $2::date)",
    [from, to],
    role,
  );
const baseline = (args, role = null) =>
  call("public.get_course_rate_baseline($1::date)", args, role);
const nari = (date, venue, role = null) =>
  call(
    "public.get_waku_nari_baseline($1::date, $2::smallint)",
    [date, venue],
    role,
  );
const count = async (sql) => (await db.query(sql)).rows[0].n;

before(async () => {
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
  );
  await db.exec(`
    CREATE TABLE races(race_id VARCHAR PRIMARY KEY, race_date DATE, venue_code SMALLINT, cancellation_status TEXT);
    CREATE TABLE race_results(race_id VARCHAR PRIMARY KEY, rank1 SMALLINT, rank2 SMALLINT, rank3 SMALLINT, race_status TEXT,
      actual_course_1 SMALLINT, actual_course_2 SMALLINT, actual_course_3 SMALLINT,
      actual_course_4 SMALLINT, actual_course_5 SMALLINT, actual_course_6 SMALLINT);
    ALTER TABLE races ENABLE ROW LEVEL SECURITY;
    ALTER TABLE race_results ENABLE ROW LEVEL SECURITY;
    CREATE POLICY races_read ON races FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY race_results_read ON race_results FOR SELECT TO anon, authenticated USING (true);
    GRANT SELECT ON races, race_results TO anon, authenticated, service_role;
  `);
  await db.exec(migration);
  await db.exec(migration); // 2回当てても失敗しない
  // 2026-11-01 会場1: 枠なり / 2号艇が1コースに前付けして1着・1号艇2着・3号艇3着 / 数えない4つ / 6号艇欠場で3着なし
  await race("2026-11-01", 1, NARI, [1, 2, 3]);
  await race("2026-11-01", 1, [2, 1, 3, 4, 5, 6], [2, 1, 3]);
  await race("2026-11-01", 1, NARI, [1, 2, 3], { cancellation: "confirmed" });
  await race("2026-11-01", 1, NARI, [1, 2, 3], { status: "no_race" });
  await race("2026-11-01", 1, NARI, [null, null, null]);
  await race("2026-11-01", 1, [1, 2, 3, 4, 5, null], [4, 5, null]);
  await race("2026-11-02", 2, NARI, [3, 1, 2]);
});

test("233: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる", () => {
  const r = inspectMigration(migration);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
});

test("233: compute が日×会場×コース／枠番の数を数え、除外を除く", async () => {
  const r = await compute("2026-11-01", "2026-11-03");
  assert.equal(r.runs, 6 + 6 + 5 + 6);
  const cell = async (course) =>
    (
      await db.query(
        "SELECT entries, wins, top2, top3 FROM course_daily_counts WHERE race_date='2026-11-01' AND venue_code=1 AND course=$1",
        [course],
      )
    ).rows[0];
  assert.deepEqual(await cell(1), { entries: 3, wins: 2, top2: 2, top3: 2 });
  assert.deepEqual(await cell(2), { entries: 3, wins: 0, top2: 2, top3: 2 });
  // 5コースは4号艇欠の3レース目で rank2 が 5、rank3 が null: 3連を誤って数えない
  assert.deepEqual(await cell(5), { entries: 3, wins: 0, top2: 1, top3: 1 });
  const w = await db.query(
    "SELECT boat, entries, same FROM waku_nari_daily_counts WHERE race_date='2026-11-01' AND venue_code=1 ORDER BY boat",
  );
  assert.deepEqual(
    w.rows.map((x) => [x.boat, x.entries, x.same]),
    [
      [1, 3, 2],
      [2, 3, 2],
      [3, 3, 3],
      [4, 3, 3],
      [5, 3, 3],
      [6, 2, 2],
    ],
  );
});

test("233: 再実行で書く行は 0。窓の中で消えたキーは消え、窓の外は残り、直すと直した行だけ書く", async () => {
  const again = await compute("2026-11-01", "2026-11-03");
  assert.deepEqual(again.course, { written: 0, deleted: 0 });
  assert.deepEqual(again.waku, { written: 0, deleted: 0 });
  assert.equal(again.runs, 23);
  const total = await count(
    "SELECT count(*)::int AS n FROM course_daily_counts",
  );
  await db.query(
    "UPDATE races SET cancellation_status='confirmed' WHERE race_date='2026-11-02'",
  );
  const gone = await compute("2026-11-02", "2026-11-03", "service_role"); // 窓は2日目だけ
  assert.equal(gone.course.deleted, 6);
  assert.equal(gone.waku.deleted, 6);
  assert.equal(
    await count("SELECT count(*)::int AS n FROM course_daily_counts"),
    total - 6,
  );
  assert.ok(
    (await count(
      "SELECT count(*)::int AS n FROM course_daily_counts WHERE race_date='2026-11-01'",
    )) > 0,
  );
  await db.query(
    "UPDATE races SET cancellation_status=NULL WHERE race_date='2026-11-02'",
  );
  assert.equal((await compute("2026-11-02", "2026-11-03")).course.written, 6);
  // 着順を直すと、変わった行（1着と2着が入れ替わる1・3コース）だけ書く
  await db.query(
    "UPDATE race_results SET rank1=1, rank2=3, rank3=2 WHERE race_id LIKE '2026-11-02-%'",
  );
  assert.equal((await compute("2026-11-02", "2026-11-03")).course.written, 2);
});

test("233: compute の期間の誤りは例外、anon・authenticated は呼べない", async () => {
  for (const [f, t] of [
    ["2026-11-03", "2026-11-03"],
    ["2026-11-01", "2027-01-03"],
    [null, "2026-11-03"],
  ]) {
    await assert.rejects(compute(f, t), /期間が違う/);
  }
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(
      compute("2026-11-01", "2026-11-03", role),
      /permission denied/,
    );
  }
});

test("233: get_course_rate_baseline の窓は [レースの日−730日, レースの日)、from・to は数えた日", async () => {
  await db.query("TRUNCATE course_daily_counts");
  const ins = (d, e, w) =>
    db.query(
      "INSERT INTO course_daily_counts(race_date, venue_code, course, entries, wins, top2, top3) VALUES ($1,1,1,$2,$3,$3,$3)",
      [d, e, w],
    );
  await ins("2024-11-02", 100, 100); // 731日前: 入らない
  await ins("2024-11-03", 10, 5); // 730日前: 入る
  await ins("2026-11-02", 10, 3);
  await ins("2026-11-03", 100, 100); // レースの日: 入らない
  const r = await baseline(["2026-11-03"], "anon");
  assert.deepEqual(r.national["1"], {
    entries: 20,
    wins: 8,
    top2: 8,
    top3: 8,
    winRate: 40,
    top2Rate: 40,
    top3Rate: 40,
  });
  assert.equal(r.national["2"].winRate, null);
  assert.equal(r.from, "2024-11-03");
  assert.equal(r.to, "2026-11-02");
  await assert.rejects(baseline([null]), /null/);
});

test("233: get_waku_nari_baseline は枠番ごと・全体・会場の絞り、範囲外の会場は例外", async () => {
  await db.query("TRUNCATE waku_nari_daily_counts");
  const ins = (v, b, e, s) =>
    db.query(
      "INSERT INTO waku_nari_daily_counts(race_date, venue_code, boat, entries, same) VALUES ('2026-11-02',$1,$2,$3,$4)",
      [v, b, e, s],
    );
  await ins(1, 1, 10, 10);
  await ins(1, 6, 10, 5);
  await ins(2, 6, 10, 9);
  const all = await nari("2026-11-03", null, "anon");
  assert.deepEqual(all.byBoat["6"], { entries: 20, same: 14, rate: 70 });
  assert.deepEqual(all.all, { entries: 30, same: 24, rate: 80 });
  const v1 = await nari("2026-11-03", 1, "anon");
  assert.deepEqual(v1.all, { entries: 20, same: 15, rate: 75 });
  assert.equal(v1.byBoat["2"].rate, null);
  await assert.rejects(nari("2026-11-03", 25), /1〜24/);
});

test("233: 枠なり率は画面の選手の値と同じ除外・同じ式（同じ走の期待値は verify-course-daily-counts-parity.js が computeWakuNariRate で固定）", async () => {
  await db.query("TRUNCATE course_daily_counts, waku_nari_daily_counts");
  await race("2026-10-01", 3, [2, 1, 3, 4, 5, 6], [2, 1, 3]);
  await race("2026-10-01", 3, NARI, [1, 3, 2]);
  await race("2026-10-01", 3, NARI, [null, null, null], { status: "no_race" });
  await compute("2026-10-01", "2026-10-02");
  const sql = await nari("2026-11-01", null);
  assert.equal(sql.all.entries, 12);
  assert.equal(sql.all.same, 10);
  assert.ok(Math.abs(sql.all.rate - (10 / 12) * 100) < 1e-3);
});

test("233: STABLE（読み手）・VOLATILE（書き手）・SECURITY INVOKER・search_path 固定、anon の EXECUTE は読み手だけ", async () => {
  const { rows } = await db.query(`
    SELECT p.proname, p.provolatile, p.prosecdef, p.proconfig,
           has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
           EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS public_exec
    FROM pg_proc p WHERE p.proname IN ('compute_course_daily_counts','get_course_rate_baseline','get_waku_nari_baseline') ORDER BY 1`);
  assert.deepEqual(
    rows.map((r) => [
      r.proname,
      r.provolatile,
      r.prosecdef,
      r.anon_exec,
      r.public_exec,
    ]),
    [
      ["compute_course_daily_counts", "v", false, false, false],
      ["get_course_rate_baseline", "s", false, true, false],
      ["get_waku_nari_baseline", "s", false, true, false],
    ],
  );
  for (const r of rows)
    assert.deepEqual(r.proconfig, ["search_path=public, pg_temp"]);
});
