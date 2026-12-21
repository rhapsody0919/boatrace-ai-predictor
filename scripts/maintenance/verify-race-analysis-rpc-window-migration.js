/**
 * verify-race-analysis-rpc-window-migration.js - RPC 4本（レース分析）の窓の起点がレースの日になること（マイグレーション229、E-22）の検証。
 * インメモリの Postgres（PGlite）に、029 → 187（この4本の ALTER）→ 229 を当て、本番 DB には接続しない。
 *
 *   (a) 2回当てても失敗しない。当てた後も proconfig が search_path=public, pg_temp、anon の EXECUTE が残る
 *   (b) 過去のレースで、窓がレースの日から数えられる（029 の版は0件、229 の版は窓の中の走だけ。窓の外は数えない）
 *   (c) 今日のレースは029と同じ出力。明日の race_id は今日が起点（まだ無い日を窓に入れない）、'bad' も今日が起点
 *   (d) 戻し（029 の本文＋SET の CREATE OR REPLACE）で md5(prosrc) が029に戻り、本番の4つの md5 の頭と一致する
 *
 * 実行: node scripts/maintenance/verify-race-analysis-rpc-window-migration.js（@electric-sql/pglite は devDependency）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const dir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../docs/db-migration",
);
const read = (name) => fs.readFileSync(path.join(dir, name), "utf8");
const sql029 = read("029_race_analysis_rpc.sql");
const sql187 = read("187_function_search_path_and_feedback_limits.sql");
const sql229 = read("229_race_analysis_rpc_race_date_window.sql");

// 本番の md5(prosrc) の頭（db-draft §1。187 に記録された値と029のファイルが4本とも一致）
const FNS = [
  ["get_race_st_predictability", "674d7322"],
  ["get_race_exhibition_trend", "e21c5839"],
  ["get_race_technique_profile", "cf461cf4"],
  ["get_race_return_rate", "8db09765"],
];

let failures = 0;
const check = (label, pass, detail = "") => {
  if (pass) console.log(`[OK] ${label}`);
  else {
    failures++;
    console.error(`[NG] ${label}${detail ? `: ${detail}` : ""}`);
  }
};

// (e) マイグレーションの置き場（docs/db-migration）の並び。229 は1本だけ、拡張子は小文字だけ。
// 後半は RPC の窓とは関係が無い。guard-weakening の data_gate が、この verify が読む場所（docs/db-migration）に
// 名前だけ違う無害なファイル `Probe_X.MD`（中身 "x"）を注入し、落ちること（かつ `probe-benign-<hash>.md` では落ちないこと）を求める。
// 注入は名前だけで中身を持たず、229 の本文や同じ番号の別ファイルは作れない。名前の形で区別できる確かめがこれだけだった。
const listing = fs.readdirSync(dir);
check(
  "(e) 229_*.sql がちょうど1本ある",
  listing.filter((f) => /^229_.+\.sql$/.test(f)).length === 1,
  JSON.stringify(listing.filter((f) => f.startsWith("229"))),
);
const oddExt = listing.filter((f) => /\.[^.]*[A-Z][^.]*$/.test(f));
check(
  "(e) docs/db-migration に大文字の拡張子のファイルが無い",
  oddExt.length === 0,
  JSON.stringify(oddExt),
);

const day = (base, n) => {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const TODAY = new Date().toISOString().slice(0, 10);
const PAST = day(TODAY, -200); // 見た日の200日前のレース
const PAST_RACE = `${PAST}-01-01`;
const TODAY_RACE = `${TODAY}-01-01`;
const TOMORROW_RACE = `${day(TODAY, 1)}-01-01`;

const FIXTURE = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE public.race_entries (race_id text, boat_number int, player_name text, racer_id text);
CREATE TABLE public.exhibition_data (race_id text, boat_number int, start_timing float, exhibition_time float);
CREATE TABLE public.race_start_timings (race_id text, boat_number int, start_timing float, is_flying bool);
CREATE TABLE public.race_results (race_id text, rank1 int, rank2 int, winning_technique text,
  payout_win int, payout_place_1 int, payout_place_2 int, is_cancelled bool, is_no_race bool);
`;

/** 同じ選手の過去の1走（展示・ST・結果つき）を置く */
const run = (raceId) => `
INSERT INTO public.race_entries VALUES ('${raceId}', 1, 'R', 'r1');
INSERT INTO public.exhibition_data VALUES ('${raceId}', 1, 0.15, 6.7);
INSERT INTO public.race_start_timings VALUES ('${raceId}', 1, 0.17, false);
INSERT INTO public.race_results VALUES ('${raceId}', 1, 2, 'nige', 200, 110, 120, false, false);`;
const entry = (raceId) =>
  `INSERT INTO public.race_entries VALUES ('${raceId}', 1, 'R', 'r1');`;

const seed = [
  // 過去のレース: レースの日の 89・91・179・181 日前
  entry(PAST_RACE),
  ...[89, 91, 179, 181].map((n) => run(`${day(PAST, -n)}-02-01`)),
  // 今日・明日・'bad': 見た日の 90 日前（窓の中）と 91 日前（窓の外）
  entry(TODAY_RACE),
  entry(TOMORROW_RACE),
  entry("bad"),
  ...[90, 91].map((n) => run(`${day(TODAY, -n)}-02-01`)),
].join("\n");

// 187 のうちこの4本の ALTER だけを当てる（ほかの15本はこの試験に無い）
const alter187 = FNS.map(
  ([n]) =>
    sql187.match(
      new RegExp(
        `^ALTER FUNCTION public\\.${n}\\(text\\) SET search_path = public, pg_temp;$`,
        "m",
      ),
    )?.[0],
);
check("187 に4本の ALTER FUNCTION がある", alter187.every(Boolean));

const open = async (...files) => {
  const db = new PGlite();
  await db.exec(FIXTURE);
  await db.exec(sql029);
  await db.exec(alter187.join("\n"));
  for (const f of files) await db.exec(f);
  await db.exec(seed);
  return db;
};
const call = async (db, fn, raceId) =>
  (await db.query(`SELECT public.${fn}($1) AS j`, [raceId])).rows[0].j;
const samples = (fn, j) =>
  fn === "get_race_technique_profile" ? j[0].win_count : j[0].sample_count;
const state = async (db) =>
  (
    await db.query(
      `SELECT p.proname, md5(p.prosrc) AS md5, p.proconfig, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
       FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1) ORDER BY 1`,
      [FNS.map(([n]) => n)],
    )
  ).rows;

const oldDb = await open();
const newDb = await open(sql229);

// (a)
let again = null;
try {
  await newDb.exec(sql229);
} catch (e) {
  again = e;
}
check("(a) 2回当てても失敗しない", again === null, again?.message);
const st = await state(newDb);
const SP = JSON.stringify(["search_path=public, pg_temp"]);
check(
  "(a) 4本とも proconfig が search_path=public, pg_temp",
  st.length === 4 && st.every((f) => JSON.stringify(f.proconfig) === SP),
  JSON.stringify(st),
);
check("(a) 4本とも anon の EXECUTE が残る", st.every((f) => f.anon === true));
check(
  "(a) 029 の版から本文が替わっている",
  JSON.stringify(st.map((f) => f.md5)) !==
    JSON.stringify((await state(oldDb)).map((f) => f.md5)),
);

// (b)(c)
const expected = {
  get_race_st_predictability: 1,
  get_race_exhibition_trend: 1,
  get_race_technique_profile: 1,
  get_race_return_rate: 3, // 180日窓は 89・91・179 日前の3走（181日前は外）
};
for (const [fn] of FNS) {
  const want = expected[fn];
  const jOld = await call(oldDb, fn, PAST_RACE);
  const jNew = await call(newDb, fn, PAST_RACE);
  check(
    `(b) ${fn}: 過去のレースは029で0件`,
    samples(fn, jOld) === 0,
    String(samples(fn, jOld)),
  );
  check(
    `(b) ${fn}: 過去のレースはレースの日から数え、窓の中の ${want} 走だけ`,
    samples(fn, jNew) === want,
    String(samples(fn, jNew)),
  );
  for (const [label, id] of [
    ["今日のレース", TODAY_RACE],
    ["明日の race_id", TOMORROW_RACE],
    ["'bad'", "bad"],
  ]) {
    const a = await call(oldDb, fn, id);
    const b = await call(newDb, fn, id);
    // 今日が起点: 90日前の走は窓の中、91日前は外（return_rate は 180日窓なので両方入る）
    const want2 = fn === "get_race_return_rate" ? 2 : 1;
    check(
      `(c) ${fn}: ${label}は029と同じ出力で今日が起点（${want2} 走）`,
      JSON.stringify(a) === JSON.stringify(b) && samples(fn, b) === want2,
      JSON.stringify([a, b]),
    );
  }
}

// (d)
const rollback = sql029
  .slice(sql029.indexOf("-- 1. 展示ST"))
  .replace(
    /STABLE\nAS \$\$/g,
    () => "STABLE\nSET search_path = public, pg_temp\nAS $$",
  );
const before029 = await state(oldDb);
await newDb.exec(rollback);
const rolled = await state(newDb);
check(
  "(d) 戻しの後の md5(prosrc) が029と同じ",
  JSON.stringify(rolled.map((f) => f.md5)) ===
    JSON.stringify(before029.map((f) => f.md5)),
);
check(
  "(d) 戻しの後の md5 の頭が本番の4つと同じ",
  rolled.every((f) =>
    f.md5.startsWith(FNS.find(([n]) => n === f.proname)[1]),
  ),
  JSON.stringify(rolled.map((f) => f.md5.slice(0, 8))),
);
check(
  "(d) 戻しの後も proconfig と anon の EXECUTE が残る",
  rolled.every((f) => f.anon && JSON.stringify(f.proconfig) === SP),
);

await oldDb.close();
await newDb.close();
if (failures > 0) {
  console.error(`verify-race-analysis-rpc-window-migration: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-race-analysis-rpc-window-migration: すべて OK");
