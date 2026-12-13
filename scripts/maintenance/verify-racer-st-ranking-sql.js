// スタートの速さランキングの元の表と書き手の関数（マイグレーション 234、docs/design/racer-st-ranking/db-draft.md）の再現テスト。
// PGlite に本番と同じ形の縮約の表（run_facts・race_facts、RLS 有効・ポリシー無し）を作り、234 を当てて確かめる。外部接続なし。
//   - 順位は選手ページ（src/pure/racerStartMetrics.js）と同じ: ST 0 以上 1 未満・F でない・着欄が F/L/欠でない艇だけを rank()。0.00 は数え、同タイムは同順位
//   - 窓は結果のある不成立でないレースで、欠場を除いた新しい順の p_window 走。p_since より前・p_until より後は入らない
//   - 書き手の関数は service_role（BYPASSRLS）だけが呼べる。表は anon が読めて書けない
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const db = new PGlite();
const DIR = new URL("../../docs/db-migration/", import.meta.url);
const FILE = readdirSync(DIR).filter((f) => /^234_.+\.sql$/.test(f));
const migration = readFileSync(
  new URL(FILE[0] ?? "234_missing.sql", DIR),
  "utf8",
);

const A = 4001;
const B = 4002;
const H = 4003;

/** 1レース。boats は [racer_id, st, { course, flying, mark, cls }] */
async function race(id, boats, { hasResult = true, status = "normal" } = {}) {
  const date = id.slice(0, 10);
  await db.query(
    "INSERT INTO race_facts(race_id, race_date, has_result, race_status) VALUES ($1,$2,$3,$4)",
    [id, date, hasResult, status],
  );
  let boat = 0;
  for (const [racer, st, o = {}] of boats) {
    boat += 1;
    await db.query(
      `INSERT INTO run_facts(race_id, boat_number, race_date, racer_id, racer_class, course, start_timing, is_flying, finish_mark)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, boat, date, racer, "cls" in o ? o.cls : "B1", o.course ?? boat, st, o.flying ?? false, o.mark ?? null],
    );
  }
}

/** role を付けて関数を呼び、racer_id ごとの行を返す */
async function compute(role, from = 4000, to = 4099, window = 3) {
  await db.exec(`SET ROLE ${role}`);
  try {
    const { rows } = await db.query(
      "SELECT * FROM public.compute_racer_st_ranking($1, $2, '2026-11-01'::date, '2026-11-10'::date, $3)",
      [from, to, window],
    );
    return new Map(rows.map((r) => [r.racer_id, r]));
  } finally {
    await db.exec("RESET ROLE");
  }
}

// PGlite は date を Date（UTC の0時）で返す
const ymd = (d) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const close = (actual, expected, label) =>
  assert.ok(
    Math.abs(Number(actual) - expected) < 1e-9,
    `${label}: ${actual} ≠ ${expected}`,
  );

before(async () => {
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE plain_writer;",
  );
  await db.exec(`
    CREATE TABLE race_facts(race_id TEXT PRIMARY KEY, race_date DATE NOT NULL, has_result BOOLEAN NOT NULL, race_status TEXT);
    CREATE TABLE run_facts(race_id TEXT NOT NULL, boat_number SMALLINT NOT NULL, race_date DATE NOT NULL, racer_id INTEGER,
      racer_class TEXT, course SMALLINT, start_timing NUMERIC, is_flying BOOLEAN, finish_mark TEXT, PRIMARY KEY (race_id, boat_number));
    ALTER TABLE race_facts ENABLE ROW LEVEL SECURITY;
    ALTER TABLE run_facts ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON race_facts, run_facts TO service_role, plain_writer;
  `);
  await db.exec(migration);
  await db.exec(migration); // 2回当てても失敗しない
  // p_since より前（窓に入らない）
  await race("2026-10-31-01-01", [[A, 0.1], [B, 0.2]]);
  // 窓の外へ押し出される一番古い走（p_window=3）
  await race("2026-11-01-01-01", [[A, 0.1], [B, 0.1], [null, 0.05], [4090, 0.2]]);
  // 0.00 はトップ。F（着欄が空）と L は順位に入れない。racer_id が NULL の艇も他の艇の順位・相手の平均に入る
  await race("2026-11-02-01-01", [
    [A, 0, { course: 2 }],
    [B, 0.12],
    [null, 0.05],
    [4091, 0.01, { flying: true }],
    [4092, 0.3, { mark: "L" }],
  ]);
  // 欠場は窓の枠を食わない
  await race("2026-11-03-01-01", [[A, null, { mark: "欠" }], [B, 0.15]]);
  // A は2位。F（着欄 F）は順位に入れない
  await race("2026-11-04-01-01", [
    [A, 0.15, { course: 3 }],
    [B, 0.02],
    [4093, 0.01, { flying: true, mark: "F" }],
  ]);
  // 結果の無いレース・不成立は窓に入らない
  await race("2026-11-05-01-01", [[A, 0.05], [B, 0.3]], { hasResult: false });
  await race("2026-11-06-01-01", [[A, 0.05], [B, 0.3]], { status: "no_race" });
  // 同タイムは同じ1位。級は窓の最新の走の級
  await race("2026-11-07-01-01", [
    [A, 0.2, { course: 1, cls: "A2" }],
    [B, 0.2],
    [4094, 0.25],
  ]);
  // 順位の付く艇が自分だけ（相手との差に入れない）
  await race("2026-11-08-02-01", [[H, 0.18], [4095, 0.05, { flying: true, mark: "F" }]]);
  // race_status が NULL でも窓に入る。ST 1 以上・着欄 F（is_flying は false）は順位に入れない。
  // 順位の付く走が0の選手（4004 は級も NULL）と、残った1艇だけがトップ（4006）
  await race(
    "2026-11-09-03-01",
    [
      [4004, 1.2, { cls: null }],
      [4005, 0.1, { mark: "F" }],
      [4006, 0.14],
    ],
    { status: null },
  );
  // p_until より後
  await race("2026-11-11-01-01", [[A, 0.3], [B, 0.01]]);
});

test("234: db-apply の検査で拒否が無く、ファイル自身の BEGIN〜COMMIT で当たる", () => {
  const r = inspectMigration(migration);
  assert.deepEqual(r.rejections, []);
  assert.equal(r.mode, "file-transaction");
});

test("234: 窓・順位・相手との差・1コースの走を選手ページと同じ定義で数える", async () => {
  const rows = await compute("service_role");
  const a = rows.get(A);
  assert.ok(a, "A の行がある");
  assert.equal(a.racer_class, "A2");
  assert.equal(Number(a.window_runs), 3);
  assert.equal(Number(a.ranked_runs), 3);
  assert.equal(Number(a.top_count), 2);
  assert.equal(Number(a.rank_sum), 1 + 2 + 1);
  close(a.st_sum, 0 + 0.15 + 0.2, "st_sum");
  close(a.st_sumsq, 0 + 0.0225 + 0.04, "st_sumsq");
  // 相手の平均 − 自分: 11/2 (.12+.05)/2−0=.085、11/4 .02−.15=−.13、11/7 (.20+.25)/2−.20=.025
  close(a.rel_sum, 0.085 - 0.13 + 0.025, "rel_sum");
  close(a.rel_sumsq, 0.007225 + 0.0169 + 0.000625, "rel_sumsq");
  assert.equal(Number(a.rel_runs), 3);
  assert.equal(Number(a.course1_runs), 1);
  assert.equal(ymd(a.window_start), "2026-11-02");
  assert.equal(ymd(a.window_end), "2026-11-07");

  // B の窓は 11/7・11/4・11/3: 11/7 同タイムの1位、11/4 1位、11/3 1位（相手が欠だけ）
  const b = rows.get(B);
  assert.equal(Number(b.window_runs), 3);
  assert.equal(Number(b.top_count), 3);
  assert.equal(Number(b.rel_runs), 2);

  // 順位の付く艇が自分だけ: トップに数え、相手との差には入れない
  const h = rows.get(H);
  assert.equal(Number(h.ranked_runs), 1);
  assert.equal(Number(h.top_count), 1);
  assert.equal(Number(h.rel_runs), 0);
  close(h.rel_sum, 0, "H rel_sum");

  const z = rows.get(4004);
  assert.ok(z, "順位の付く走が0でも行がある");
  assert.equal(z.racer_class, null);
  assert.equal(Number(z.window_runs), 1);
  assert.equal(Number(z.ranked_runs), 0);
  assert.equal(Number(z.top_count), 0);
  close(z.st_sum, 0, "4004 st_sum");
  assert.equal(Number(rows.get(4005).ranked_runs), 0);
  assert.equal(Number(rows.get(4006).top_count), 1);
  assert.equal(Number(rows.get(4006).rel_runs), 0);

  // 帯の外の選手は返らない
  assert.equal((await compute("service_role", 4001, 4001)).size, 1);
});

test("234: BYPASSRLS の無い役は run_facts を読めず0行、anon は関数を呼べない", async () => {
  await db.exec(
    "GRANT EXECUTE ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) TO plain_writer",
  );
  assert.equal((await compute("plain_writer")).size, 0);
  await assert.rejects(compute("anon"), /permission denied/);
  await assert.rejects(compute("authenticated"), /permission denied/);
});

test("234: 表は anon が読めて書けず、service_role が書ける。件数の CHECK が効く", async () => {
  const row = `(${A}, 'A2', 3, 3, 2, 4, 0.35, 0.0625, -0.02, 0.02475, 3, 1, '2026-11-02', '2026-11-07', 90, 1, '2026-11-10')`;
  const cols =
    "(racer_id, racer_class, window_runs, ranked_runs, top_count, rank_sum, st_sum, st_sumsq, rel_sum, rel_sumsq, rel_runs, course1_runs, window_start, window_end, window_size, rule_version, last_updated)";
  await db.exec("SET ROLE service_role");
  try {
    await db.exec(`INSERT INTO public.racer_st_ranking ${cols} VALUES ${row}`);
    await assert.rejects(
      db.exec(
        `INSERT INTO public.racer_st_ranking ${cols} VALUES (${B}, 'B1', 3, 4, 1, 4, 0.3, 0.03, 0, 0, 3, 1, '2026-11-02', '2026-11-07', 90, 1, '2026-11-10')`,
      ),
      /check constraint/,
    );
  } finally {
    await db.exec("RESET ROLE");
  }
  await db.exec("SET ROLE anon");
  try {
    const { rows } = await db.query("SELECT racer_id FROM public.racer_st_ranking");
    assert.deepEqual(rows.map((r) => r.racer_id), [A]);
    await assert.rejects(
      db.exec(`DELETE FROM public.racer_st_ranking WHERE racer_id = ${A}`),
      /permission denied/,
    );
  } finally {
    await db.exec("RESET ROLE");
  }
});
