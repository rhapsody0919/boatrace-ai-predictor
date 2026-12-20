// 締切前の再予想の cron が書く行（liveRow の出力）が、マイグレーション 243 の outer_alert_live に service_role で PostgREST と同じ JSON の経路で入ること（1R の気象の欠け・待ちの期限切れの欠け・前のレースの気象・cond_top が null・x_late に null）と、壊れた確率は CHECK で落ちて cron のエラーになること
//   - 230 の後に 243 を当てた PGlite に、JSON.stringify した行を jsonb_populate_record で入れる（PostgREST の insert と同じく、NaN は JSON で null になる）
//   - 入れた後に読み戻し、120組の和・cond_top・x_late の null・wx_observed_at が保たれていること
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { liveRow } from "../../src/pure/outerAlertLiveDecide.js";

const DIR = new URL("../../docs/db-migration/", import.meta.url);
const read = (n) => readFileSync(new URL(readdirSync(DIR).find((f) => new RegExp(`^${n}_.+\\.sql$`).test(f)), DIR), "utf8");
const ROLES = [
  "CREATE ROLE anon", "CREATE ROLE authenticated", "CREATE ROLE service_role BYPASSRLS", "CREATE ROLE owner243 NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO owner243", "GRANT anon, authenticated, service_role TO owner243",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
];
const STUBS = `
CREATE TABLE public.race_facts (race_id text PRIMARY KEY, venue_code int, race_number int, has_result boolean, field_gender text, finish_order int[]);
CREATE TABLE public.run_facts (race_id text, racer_id int, race_date date, boat_number int, course int, finish_rank int,
  is_flying boolean, is_late_start boolean, start_timing numeric, PRIMARY KEY (race_id, racer_id));`;
const asOwner = (db, sql) => db.exec(["BEGIN", "SET LOCAL ROLE owner243", sql, "COMMIT"].join(";\n"));

let shared;
const boot = () =>
  (shared ??= (async () => {
    const db = new PGlite();
    await db.exec(ROLES.join("; "));
    await db.exec(`SET ROLE owner243; ${STUBS}; RESET ROLE`);
    await asOwner(db, read(230));
    await asOwner(db, read(243));
    return db;
  })());

/** cron と同じ1行の upsert（ignoreDuplicates）を、PostgREST と同じ JSON の経路で service_role から */
async function insert(db, row) {
  const keys = Object.keys(row);
  await db.exec("BEGIN; SET LOCAL ROLE service_role");
  try {
    const r = await db.query(
      `INSERT INTO public.outer_alert_live (${keys.join(",")}) SELECT ${keys.join(",")} FROM jsonb_populate_record(NULL::public.outer_alert_live, $1::jsonb)
       ON CONFLICT (race_id) DO NOTHING RETURNING race_id`,
      [JSON.stringify(row)],
    );
    await db.exec("COMMIT");
    return r.rows.length;
  } catch (e) {
    await db.exec("ROLLBACK");
    throw e;
  }
}

// 6艇の確率（1号艇が強い）と、そこから作った条件つきの2着・3着と120組（P×Q2×Q3）
const P = [0.45, 0.18, 0.13, 0.11, 0.08, 0.05];
const cond = (skip) => {
  const s = P.reduce((a, v, b) => (skip.includes(b) ? a : a + v), 0);
  return P.map((v, b) => (skip.includes(b) ? 0 : v / s));
};
const result = (p = P) => {
  const q2 = p.map((_, w) => cond([w]));
  const trifecta = {};
  for (let w = 0; w < 6; w++) for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++)
    if (w !== j && j !== k && w !== k) trifecta[`${w + 1}-${j + 1}-${k + 1}`] = p[w] * q2[w][j] * cond([w, j])[k];
  return { p, q2, trifecta };
};
const late = (holes = []) => Array.from({ length: 6 }, (_, b) => Array.from({ length: 8 }, (_, c) => (holes.includes(`${b}:${c}`) ? NaN : 0.1 * b + c)));
const MISSING = { src: "missing", weather: { windSpeed: null, waveHeight: null, windSector: null }, observedAt: null };
const row = (over = {}) =>
  liveRow({
    raceId: "2026-12-20-01-05", raceDate: "2026-12-20", racerIds: [4001, 4002, 4003, 4004, 4005, 4006], result: result(),
    rookie: [false, false, false, false, true, false], late: late(), weather: MISSING, morningModelVersion: "c1", liveModelVersion: "live1", ...over,
  });
const back = async (db, id) => (await db.query(`SELECT * FROM public.outer_alert_live WHERE race_id = $1`, [id])).rows[0];

test("1R の気象の欠け・待ちの期限切れの欠け・前のレースの気象の行が入り、読み戻すと値が保たれる", async () => {
  const db = await boot();
  assert.equal(await insert(db, row({ raceId: "2026-12-20-01-01" })), 1);
  assert.equal(await insert(db, row({ raceId: "2026-12-20-01-07" })), 1); // weather_timeout で書く欠け
  const prev = { src: "prev_result", weather: { windSpeed: 3, waveHeight: 2, windSector: "tail" }, observedAt: "2026-12-20T03:11:00.000Z" };
  assert.equal(await insert(db, row({ raceId: "2026-12-20-01-08", weather: prev })), 1);
  const r = await back(db, "2026-12-20-01-08");
  assert.equal(r.wx_src, "prev_result");
  assert.equal(r.wx_observed_at.toISOString(), prev.observedAt);
  assert.ok(Math.abs(r.p_trifecta.reduce((s, v) => s + v, 0) - 1) < 1e-5);
  assert.equal(r.cond_top.length, 3);
  assert.ok(r.cond_top.every((c) => c.first !== 5), "朝の新人は1着の候補から除く");
  assert.equal((await back(db, "2026-12-20-01-01")).wx_observed_at, null);
});

test("cond_top が null（6艇とも新人）・x_late に null（展示の欠け）の行が入る", async () => {
  const db = await boot();
  const r1 = row({ raceId: "2026-12-20-02-03", rookie: Array(6).fill(true) });
  assert.equal(r1.cond_top, null);
  assert.equal(await insert(db, r1), 1);
  assert.equal((await back(db, "2026-12-20-02-03")).cond_top, null);
  assert.equal(await insert(db, row({ raceId: "2026-12-20-02-04", late: late(["2:0", "5:7"]) })), 1);
  const x = (await back(db, "2026-12-20-02-04")).x_late;
  assert.equal(x.rows[2][0], null);
  assert.equal(x.rows[5][7], null);
  assert.equal(x.rows[0][1], 1);
  assert.equal(x.cols.length, 8);
});

test("2回目は書かず最初の値が残る。壊れた確率（範囲の外・NaN）は CHECK で落ちて cron のエラーになる", async () => {
  const db = await boot();
  assert.equal(await insert(db, row({ raceId: "2026-12-20-03-05", liveModelVersion: "first" })), 1);
  assert.equal(await insert(db, row({ raceId: "2026-12-20-03-05", liveModelVersion: "second" })), 0);
  assert.equal((await back(db, "2026-12-20-03-05")).live_model_version, "first");
  const broken = [
    ["p_win が1を越える", { ...row({ raceId: "2026-12-20-03-06" }), p_win: [1.2, 0, 0, 0, 0, 0] }],
    ["p_win に NaN（JSON で null）", { ...row({ raceId: "2026-12-20-03-07" }), p_win: [NaN, 0.2, 0.2, 0.2, 0.2, 0.2] }],
    ["1R で気象が欠けでない", row({ raceId: "2026-12-20-03-01", weather: { src: "prev_result", weather: {}, observedAt: "2026-12-20T03:11:00.000Z" } })],
  ];
  for (const [name, r] of broken) await assert.rejects(insert(db, r), (e) => e.code === "23514", name);
});
