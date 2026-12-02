// 全国の人気×枠番ごとの着順の数の SQL（docs/db-migration/220_popularity_finish_distribution.sql。案は docs/design/popularity-finish/db-draft.md）の数え方と権限を守る。
// PGlite に本番と同じ形の縮約の表（race_results・race_odds_final・race_start_timings、RLS 有効）を作り、マイグレーションを2回流す。
//   - 数えるのは、窓 [p_from, p_to] の中で結果があり不成立でなく、6艇の単勝がそろって全部 >0 のレースだけ。除いた数は理由ごと（no_odds・not_six・zero_odds）
//   - 同じオッズの艇は、またがる順位に 1/ties ずつ数える（2,2,4 にしない）
//   - 返還艇と、finish_mark が 1〜6 以外の艇は、rank に入っていても着に数えない
//   - 不変量: Σfirst = races、艇ごとの Σboats = races
//   - RPC は service_role だけが呼べ、表は匿名が読めて書けない
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";

const sql = await readFile(
  new URL(
    "../../docs/db-migration/220_popularity_finish_distribution.sql",
    import.meta.url,
  ),
  "utf8",
);
const db = new PGlite();
const FROM = "2026-10-01";
const TO = "2026-10-31";

// 枠番 n が n 番人気になる普通のオッズ
const BASE = { 1: 1.5, 2: 3, 3: 5, 4: 8, 5: 12, 6: 20 };
const RACES = [
  // 普通: 1-2-3
  { id: "2026-10-01-01-01", ranks: [1, 2, 3], odds: BASE },
  // 1号艇と2号艇が同じオッズ（1・2番人気に 0.5 ずつ）。2号艇の1着
  { id: "2026-10-01-01-02", ranks: [2, 1, 4], odds: { ...BASE, 1: 2, 2: 2 } },
  // 返還艇の5号艇が3着を埋める → 3着に数えない
  { id: "2026-10-02-01-01", ranks: [1, 2, 5], odds: BASE, refund: [5] },
  // 転覆の6号艇が3着を埋める → 3着に数えない
  { id: "2026-10-02-01-02", ranks: [1, 2, 6], odds: BASE, marks: { 6: "転" } },
  // 票0 → zero_odds で除く
  { id: "2026-10-03-01-01", ranks: [1, 2, 3], odds: { ...BASE, 6: 0 } },
  // 欠場でキーが5つ → not_six で除く
  { id: "2026-10-03-01-02", ranks: [1, 2, 3], odds: { 1: 1.5, 2: 3, 3: 5, 4: 8, 5: 12 } },
  // オッズの取り逃し → no_odds で除く
  { id: "2026-10-04-01-01", ranks: [1, 2, 3], odds: null },
  // 不成立 → どこにも数えない
  { id: "2026-10-04-01-02", ranks: [1, 2, 3], odds: BASE, status: "no_race" },
  // 窓の外
  { id: "2026-11-01-01-01", ranks: [6, 5, 4], odds: BASE },
];

before(async () => {
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
  );
  await db.exec(`
    CREATE TABLE race_results(race_id VARCHAR PRIMARY KEY, rank1 SMALLINT, rank2 SMALLINT, rank3 SMALLINT,
      refund_boats SMALLINT[], race_status TEXT);
    CREATE TABLE race_odds_final(race_id VARCHAR PRIMARY KEY, win_all JSONB);
    CREATE TABLE race_start_timings(race_id VARCHAR, boat_number SMALLINT, finish_mark TEXT, PRIMARY KEY (race_id, boat_number));
  `);
  for (const t of ["race_results", "race_odds_final", "race_start_timings"]) {
    await db.exec(`
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY ${t}_read ON ${t} FOR SELECT TO anon, authenticated, service_role USING (true);
      GRANT SELECT ON ${t} TO anon, authenticated, service_role;`);
  }
  for (const r of RACES) {
    await db.query("INSERT INTO race_results VALUES ($1,$2,$3,$4,$5,$6)", [
      r.id,
      ...r.ranks,
      r.refund ?? null,
      r.status ?? "normal",
    ]);
    if (r.odds) {
      await db.query("INSERT INTO race_odds_final VALUES ($1, $2)", [
        r.id,
        JSON.stringify(r.odds),
      ]);
    }
    for (let b = 1; b <= 6; b += 1) {
      const place = r.ranks.indexOf(b) + 1;
      const mark = r.marks?.[b] ?? (place > 0 ? String(place) : "4");
      await db.query("INSERT INTO race_start_timings VALUES ($1, $2, $3)", [
        r.id,
        b,
        mark,
      ]);
    }
  }
  await db.exec(sql);
  // 2回流しても失敗しない（IF NOT EXISTS・CREATE OR REPLACE・DROP POLICY IF EXISTS・GRANT）
  await db.exec(sql);
});

// 役割を切り替えて RPC を呼ぶ（失敗しても役割を戻す）
const RPC_SQL =
  "SELECT * FROM public.compute_popularity_finish_distribution($1::date, $2::date) ORDER BY popularity, boat_number";
const rpc = (role) =>
  db
    .exec(`SET ROLE ${role}`)
    .then(() => db.query(RPC_SQL, [FROM, TO]))
    .then((r) => r.rows)
    .finally(() => db.exec("RESET ROLE"));

const num = (v) => Number(v);
const cell = (rows, pop, boat) =>
  rows.find((r) => r.popularity === pop && r.boat_number === boat);

test("数えるレースは6艇そろった4つで、除いた数が理由ごとに出る", async () => {
  const rows = await rpc("service_role");
  assert.ok(rows.length > 0);
  for (const r of rows) assert.equal(num(r.races), 4);
  assert.deepEqual(rows[0].excluded, { no_odds: 1, not_six: 1, zero_odds: 1 });
  assert.equal(rows[0].first_date, "2026-10-01");
  assert.equal(rows[0].last_date, "2026-10-02");
});

test("不変量: Σfirst = Σsecond = races、艇ごとの Σboats = races", async () => {
  const rows = await rpc("service_role");
  const sum = (k, f = () => true) =>
    rows.filter(f).reduce((a, r) => a + num(r[k]), 0);
  assert.equal(sum("first_count"), 4);
  assert.equal(sum("second_count"), 4);
  for (let b = 1; b <= 6; b += 1) {
    assert.equal(sum("boats", (r) => r.boat_number === b), 4, `${b}号艇`);
  }
});

test("同じオッズは、またがる順位に等分する", async () => {
  const rows = await rpc("service_role");
  assert.equal(num(cell(rows, 1, 1).boats), 3.5);
  assert.equal(num(cell(rows, 2, 1).boats), 0.5);
  assert.equal(num(cell(rows, 1, 2).boats), 0.5);
  assert.equal(num(cell(rows, 2, 2).boats), 3.5);
  // 2号艇の1着（同じオッズのレース）は 1番人気と2番人気に 0.5 ずつ
  assert.equal(num(cell(rows, 1, 2).first_count), 0.5);
  assert.equal(num(cell(rows, 2, 2).first_count), 0.5);
  assert.equal(num(cell(rows, 3, 3).boats), 4);
});

test("返還艇と転覆の艇は rank に入っていても3着に数えない", async () => {
  const rows = await rpc("service_role");
  const third = rows.reduce((a, r) => a + num(r.third_count), 0);
  // 3着が数えられるのは 1-2-3 のレースの3号艇と、同じオッズのレースの4号艇だけ
  assert.equal(third, 2);
  assert.equal(num(cell(rows, 5, 5).third_count), 0);
  assert.equal(num(cell(rows, 6, 6).third_count), 0);
  assert.equal(num(cell(rows, 3, 3).third_count), 1);
  assert.equal(num(cell(rows, 4, 4).third_count), 1);
});

test("RPC は service_role だけが呼べ、表は匿名が読めて書けない", async () => {
  await assert.rejects(() => rpc("anon"));
  await assert.rejects(() => rpc("authenticated"));
  const { rows } = await db.query(
    "SELECT has_table_privilege('anon', 'public.popularity_finish_distribution', 'SELECT') AS r, has_table_privilege('anon', 'public.popularity_finish_distribution', 'INSERT') AS w, has_table_privilege('service_role', 'public.popularity_finish_distribution', 'INSERT') AS s",
  );
  assert.deepEqual(rows[0], { r: true, w: false, s: true });
  await assert.rejects(
    () =>
      db.query(
        "INSERT INTO public.popularity_finish_distribution(scope, popularity, boat_number, boats, first_count, second_count, third_count, excluded_races, races, window_start, window_end, window_days, rule_version, last_updated) VALUES ('venue', 1, 1, 1, 0, 0, 0, '{}', 1, '2026-10-01', '2026-10-31', 31, 1, '2026-11-01')",
      ),
    "scope は今は national だけ",
  );
});

test("db-apply の検査で拒否が無い", () => {
  assert.deepEqual(inspectMigration(sql).rejections, []);
});
