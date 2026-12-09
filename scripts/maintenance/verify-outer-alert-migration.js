// マイグレーション 230（5号艇・6号艇アラートの表4つと RPC outer_alert_racer_history）が、superuser でない役で2回当てられ、配列の形・見込みの範囲を CHECK で守り、匿名は読めるが書けず RPC は呼べず、RPC が研究どおりの形で集計して不正な引数を拒むことを守る（docs/design/outer-boats-alert/db-draft.md）
//   - NOSUPERUSER の役で2回当てて落ちない（冪等）。db-apply の検査（inspectMigration）で拒否が無い。230_*.sql はちょうど1本で、置き場に大文字の拡張子の物が無い
//   - CHECK: 配列の長さ・次元・race_id と日付・p_trifecta の120要素・要素の NULL と範囲の外・新人の艇のアラート・cond_top の件数・知らない kind
//   - 権限: anon・authenticated は表を SELECT でき INSERT できない。RPC の EXECUTE は service_role だけ。ON CONFLICT DO NOTHING で最初の値が残る
//   - RPC: 101人・NULL・空は例外。first・monthly・course・recent・rookie_runs・st_all が小さな固定の走から期待の値になり、当日以降と結果の無い走を数えない
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILES = readdirSync(DIR);
const FILE = FILES.filter((f) => /^230_.+\.sql$/.test(f));
const SQL = readFileSync(new URL(FILE[0] ?? "230_missing.sql", DIR), "utf8");

const ROLE_LINES = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE owner230 NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO owner230",
  "GRANT anon, authenticated, service_role TO owner230",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
  "ALTER DEFAULT PRIVILEGES FOR ROLE owner230 IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
// RPC が読む run_facts・race_facts の最小の形（212 の列のうち RPC が使う物）
const STUBS = `
CREATE TABLE public.race_facts (race_id text PRIMARY KEY, venue_code int, race_number int, has_result boolean, field_gender text, finish_order int[]);
CREATE TABLE public.run_facts (race_id text, racer_id int, race_date date, boat_number int, course int, finish_rank int,
  is_flying boolean, is_late_start boolean, start_timing numeric, PRIMARY KEY (race_id, racer_id));`;
const apply = (db) => db.exec(["BEGIN", "SET LOCAL ROLE owner230", SQL, "COMMIT"].join(";\n"));
// PGlite の起動と適用は重い（CI の1本の上限 180 秒）ので1回だけ。各試験は互いの行に依らない
let shared;
const boot = () => {
  shared ??= (async () => {
    const db = new PGlite();
    await db.exec(ROLE_LINES.join("; "));
    await db.exec(`SET ROLE owner230; ${STUBS}; RESET ROLE`);
    await apply(db);
    return db;
  })();
  return shared;
};
const throws = (p) => p.then(() => null, (e) => String(e.message));

const TRI = `'{${Array(120).fill("0.0083").join(",")}}'`;
const ARR = (v) => `'{${Array(6).fill(v).join(",")}}'`;
const NUL6 = "'{null,null,null,null,null,null}'";
/** outer_alert_predictions に入れる行。上書きは列名 → SQL の式 */
const ins = (db, over = {}) => {
  const row = {
    race_id: "'2026-12-10-01-01'", race_date: "'2026-12-10'", racer_ids: "'{1,2,3,4,5,6}'",
    p_win: ARR(0.1), p_top2: ARR(0.3), p_top3: ARR(0.5), p_trifecta: TRI, p_top3_rookie: NUL6,
    is_female_race: "false", inputs: "'{}'", model_version: "'t'", ...over,
  };
  const keys = Object.keys(row);
  return db.query(`INSERT INTO public.outer_alert_predictions (${keys.join(",")}) VALUES (${keys.map((k) => row[k]).join(",")})`);
};

test("230_*.sql がちょうど1本で、置き場に大文字の拡張子の物が無い", () => {
  assert.deepEqual(FILE.length, 1, JSON.stringify(FILES.filter((f) => f.startsWith("230"))));
  // guard-weakening の注入（名前だけ違う無害なファイル Probe_X.MD）で落ちるための確かめ。RPC とは関係が無い
  assert.deepEqual(FILES.filter((f) => /\.[^.]*[A-Z][^.]*$/.test(f)), []);
});

test("db-apply の検査で拒否が無く、superuser でない役で2回当てて落ちない", async () => {
  assert.deepEqual(inspectMigration(SQL).rejections, []);
  const db = await boot();
  await apply(db);
  const t = await db.query(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('outer_alert_predictions','outer_alert_daily','rookie_daily','rookie_milestones') ORDER BY 1`);
  assert.equal(t.rows.length, 4);
  assert.ok(t.rows.every((r) => r.relrowsecurity));
});

test("CHECK: 配列の形・見込みの範囲・新人の艇のアラート・cond_top・kind を守る", async () => {
  const db = await boot();
  await ins(db, { race_id: "'2026-12-10-01-09'" }); // 正しい行は通る
  const bad = {
    "racer_ids が5要素": { racer_ids: "'{1,2,3,4,5}'" },
    "2次元の配列": { racer_ids: "'{{1,2,3},{4,5,6}}'" },
    "日付の違う race_id": { race_id: "'2026-12-11-01-01'" },
    "p_trifecta が119要素": { p_trifecta: `'{${Array(119).fill("0.0083").join(",")}}'` },
    "p_win の中の NULL": { p_win: "'{.1,.1,.1,.1,.1,null}'" },
    "p_top2 が1より大きい": { p_top2: "'{.3,.3,.3,.3,.3,1.5}'" },
    "p_top3 が負": { p_top3: "'{.5,.5,.5,.5,.5,-0.1}'" },
    "p_trifecta の中の NULL": { p_trifecta: `'{null,${Array(119).fill("0.0083").join(",")}}'` },
    "p_trifecta の NaN": { p_trifecta: `'{NaN,${Array(119).fill("0.0083").join(",")}}'` },
    "5号艇が新人の行のアラート": { p_top3_rookie: "'{null,null,null,null,.3,null}'", alert5_band: "1" },
    "alert6_band が3": { alert6_band: "3" },
    "cond_top が4件": { cond_top: "'[{},{},{},{}]'" },
    "cond_top が配列でない": { cond_top: "'{\"a\":1}'" },
  };
  for (const [name, over] of Object.entries(bad)) {
    assert.match(String(await throws(ins(db, over))), /check|constraint|violat/i, name);
  }
  assert.match(
    String(await throws(db.query("INSERT INTO public.rookie_milestones (racer_id, kind, achieved_on, race_id, days_since_debut, run_no) VALUES (5100,'first_2nd','2026-12-10','x',10,3)"))),
    /check|violat/i, "知らない kind",
  );
});

test("ON CONFLICT DO NOTHING で2回入れても最初の値が残る", async () => {
  const db = await boot();
  const put = (ver, band) => db.query(`INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, p_top3_rookie, is_female_race, alert6_band, inputs, model_version)
    VALUES ('2026-12-10-01-03','2026-12-10','{1,2,3,4,5,6}',${ARR(0.1)},${ARR(0.3)},${ARR(0.5)},${TRI},${NUL6},false,${band},'{}','${ver}') ON CONFLICT (race_id) DO NOTHING`);
  await put("first", 2);
  await put("second", 0);
  const r = await db.query("SELECT model_version, alert6_band FROM public.outer_alert_predictions WHERE race_id = '2026-12-10-01-03'");
  assert.deepEqual(r.rows, [{ model_version: "first", alert6_band: 2 }]);
});

test("権限: anon・authenticated は表を読めて書けず、RPC は service_role だけ", async () => {
  const db = await boot();
  const call = "SELECT public.outer_alert_racer_history(ARRAY[1], DATE '2026-12-09', 5069)";
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    const sel = await db.query("SELECT count(*)::int AS n FROM public.outer_alert_daily").then((r) => r.rows[0].n, String);
    const w = await throws(db.query("INSERT INTO public.rookie_milestones (racer_id, kind, achieved_on, race_id, days_since_debut, run_no) VALUES (1,'first_win','2026-12-10','x',1,1)"));
    const rpc = await throws(db.query(call));
    await db.exec("RESET ROLE");
    assert.equal(sel, 0, `${role} の SELECT`);
    assert.match(String(w), /permission denied/, `${role} の INSERT`);
    assert.match(String(rpc), /permission denied/, `${role} の RPC`);
  }
  await db.exec("SET ROLE service_role");
  assert.equal(await throws(db.query(call)), null, "service_role の RPC");
  await db.exec("RESET ROLE");
  const fn = await db.query("SELECT NOT prosecdef AS invoker, proconfig FROM pg_proc WHERE proname = 'outer_alert_racer_history'");
  assert.deepEqual(fn.rows, [{ invoker: true, proconfig: ["search_path=public, pg_temp"] }]);
});

test("RPC: 引数の検査と、小さな固定の走からの集計", async () => {
  const db = await boot();
  const rpc = (ids, before = "2026-12-09") => db.query("SELECT public.outer_alert_racer_history($1::int[], $2::date, 5069) AS v", [ids, before]);
  assert.match(String(await throws(rpc(Array.from({ length: 101 }, (_, i) => i + 1)))), /1〜100人/, "101人");
  assert.match(String(await throws(rpc([1, null]))), /1〜100人/, "NULL の要素");
  assert.match(String(await throws(rpc([]))), /1〜100人/, "空");
  assert.match(String(await throws(rpc(null))), /NULL がある/, "NULL の配列");

  // race_id, 会場, R, 結果, 場の性別, 着順, 選手, 艇, コース, 着, ST
  const rows = [
    ["2026-11-05-01-01", 1, 1, true, "female", [3, 1, 2, 4, 5, 6], 5100, 3, 3, 1, 0.15], // 新人の初出（女子戦）
    ["2026-12-05-02-03", 2, 3, true, "female", [1, 5, 2, 3, 4, 6], 5100, 5, 5, 2, 0.18],
    ["2026-12-07-02-01", 2, 1, true, "male", [1, 2, 3, 4, 5, 6], 3000, 1, 1, 1, 0.1],
    ["2026-12-08-01-02", 1, 2, false, "male", null, 3000, 4, 2, null, null], // 結果なし（course・recent・first に数えない。monthly には数える）
    ["2026-12-09-01-01", 1, 1, true, "male", [1, 2, 3, 4, 5, 6], 3000, 1, 1, 1, 0.09], // 当日（数えない）
  ];
  for (const [rid, v, rn, hr, g, fo, racer, boat, course, rank, st] of rows) {
    await db.query("INSERT INTO public.race_facts VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING", [rid, v, rn, hr, g, fo]);
    await db.query("INSERT INTO public.run_facts VALUES ($1,$2,$3,$4,$5,$6,false,false,$7)", [rid, racer, rid.slice(0, 10), boat, course, rank, st]);
  }
  const { v } = (await rpc([5100, 3000])).rows[0];
  assert.deepEqual(v.first["5100"], { run: "2026-11-05", female: "2026-11-05" });
  assert.deepEqual(v.first["3000"], { run: "2026-12-07", female: null });
  assert.deepEqual(v.rookie_runs, [
    { r: 5100, d: "2026-11-05", rn: 1, pos: 1 },
    { r: 5100, d: "2026-12-05", rn: 3, pos: 2 },
  ]);
  assert.deepEqual(v.recent, [
    { r: 3000, d: "2026-12-07", v: 2, pos: 1 },
    { r: 5100, d: "2026-12-05", v: 2, pos: 2 },
  ]);
  const sumN = (r) => v.course.filter((x) => x.r === r).reduce((a, x) => a + x.n, 0);
  assert.equal(sumN(5100), 2);
  assert.equal(sumN(3000), 1, "結果なしと当日は course に入らない");
  assert.deepEqual(v.monthly.filter((x) => x.r === 3000), [{ r: 3000, m: "2026-12", out_n: 1, out_in: 1, fin_n: 1, pts: 10 }]);
  const st3000 = v.st_all.filter((x) => x.r === 3000);
  assert.equal(st3000.reduce((a, x) => a + x.st_n, 0), 1);
  assert.equal(Number(st3000.find((x) => x.st_n === 1).st_sum), 0.1);
  // 起点より前に走が無い選手の first は null
  const none = (await rpc([3000], "2026-12-07")).rows[0].v;
  assert.deepEqual(none.first["3000"], { run: null, female: null });
});
