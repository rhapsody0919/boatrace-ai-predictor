// スリット隊形×コースの1日の数え（src/pure/slitCourseTally.js）と毎晩の書き手（scripts/lib/slitCourseDailyJob.js）が、母集団・除いた理由・形・同着・非完走を手で数えた件数どおりに数え、1日40行を1回で書いてから印を書き、結果の届き待ち・失敗・0件で書かず、226 の RPC の和が入力と一致することを守る（docs/design/wt-all-venues-board/db-draft.md §4-2）
// 外部接続なし（PGlite）
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { boat1ClassOf, judgeRace, tallySlitCourseDay } from "../../src/pure/slitCourseTally.js";
import { runSlitCourseDailyJob, SC_DAILY_TABLE, SC_DAYS_TABLE } from "../lib/slitCourseDailyJob.js";
import { SLIT_COURSE_DAILY_MIGRATION_SQL as SQL_226 } from "./verifyData/slit-course-daily-migration-file.js";

const D = "2026-12-01";
const quiet = () => {};

/** 6艇の行。st はコース順、boats はコース順の艇番（既定は枠なり）、rank は艇番順の finish_rank */
function runsOf(raceId, { st, boats = [1, 2, 3, 4, 5, 6], rank = [1, 2, 3, 4, 5, 6], cls = "A1", flying = [], courses } = {}) {
  return boats.map((boat, i) => ({
    race_id: raceId,
    boat_number: boat,
    course: courses ? courses[i] : i + 1,
    start_timing: st[i],
    is_flying: flying.includes(boat),
    is_late_start: false,
    finish_rank: rank[boat - 1],
    racer_class: boat === 1 ? cls : "B1",
  }));
}
const raceOf = (no, venue, finishOrder, extra = {}) => ({
  race_id: `${D}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  venue_code: venue,
  has_result: true,
  race_status: null,
  finish_order: finishOrder,
  ...extra,
});
const FLAT = [0.15, 0.15, 0.15, 0.15, 0.15, 0.15];
// 2コース凹みちょうど（15−10＝5、1段目の線）。浮動小数で割れる組
const D2_EDGE = [0.1, 0.15, 0.1, 0.1, 0.1, 0.1];
const D2_BELOW = [0.1, 0.14, 0.1, 0.1, 0.1, 0.1];

/** 手で数えた1日。会場1: A・B・C、会場2: D・E・F、会場3: G・H と数えないレース I・J */
function fixture() {
  const A = raceOf(1, 1, [1, 2, 3, 4, 5, 6]);
  const B = raceOf(2, 1, [2, 1, 3, 4, 5, 6]);
  const C = raceOf(3, 1, [1, 2, 3, 4, 5, 6]); // kb の同着 1,1,3
  const Dr = raceOf(1, 2, [3, 5, 1, null, null, null]); // 本体: 完走1艇。rank2・3 に非完走の艇が入る
  const E = raceOf(2, 2, [1, 2, 3, 4, 5, 6]);
  const F = raceOf(3, 2, [1, 2, 3, 4, 5, 6]);
  const G = raceOf(1, 3, [1, 2, 3, 4, 5, 6]);
  const H = raceOf(2, 3, [1, 2, 3, 4, 5, 6]);
  const I = raceOf(3, 3, null, { race_status: "no_race" });
  const J = raceOf(4, 3, null, { has_result: false });
  const runs = [
    ...runsOf(A.race_id, { st: FLAT }),
    // 1号艇が2コース、2号艇が1コース
    ...runsOf(B.race_id, { st: D2_EDGE, boats: [2, 1, 3, 4, 5, 6], cls: "B1" }),
    ...runsOf(C.race_id, { st: D2_BELOW, rank: [1, 1, 3, 4, 5, 6], cls: "B2" }),
    ...runsOf(Dr.race_id, { st: FLAT, rank: [null, null, 1, null, null, null], cls: null }),
    // F と ST の欠けが両方 → 先の flying_or_late
    ...runsOf(E.race_id, { st: [-0.01, null, 0.1, 0.1, 0.1, 0.1], flying: [1] }),
    ...runsOf(F.race_id, { st: [0.1, 0.1, null, 0.1, 0.1, 0.1] }),
    ...runsOf(G.race_id, { st: FLAT, courses: [1, 1, 3, 4, 5, 6] }),
    ...runsOf(H.race_id, { st: FLAT }).slice(0, 5),
  ];
  return { races: [A, B, C, Dr, E, F, G, H, I, J], runs };
}

const cell = (rows, cls, form) => rows.find((r) => r.boat1_class === cls && r.form === form);
const arr = (row, k) => [1, 2, 3, 4, 5, 6].map((c) => row[`${k}_c${c}`]);

test("1日の数え: 母集団・除いた理由・形・同着・非完走が手の数えどおり", () => {
  const { races, runs } = fixture();
  const { dailyRows, dayRows } = tallySlitCourseDay({ raceDate: D, races, runs, computedAt: "t" });
  assert.equal(dailyRows.length, 40, "5級×8形を常に返す");
  assert.deepEqual(
    dayRows.map((d) => [d.venue_code, d.races_total, d.races_judged, d.excluded]),
    [
      [1, 3, 3, { flying_or_late: 0, st_missing: 0, course_invalid: 0, no_winner: 0 }],
      [2, 3, 1, { flying_or_late: 1, st_missing: 1, course_invalid: 0, no_winner: 0 }],
      [3, 2, 0, { flying_or_late: 0, st_missing: 0, course_invalid: 2, no_winner: 0 }],
    ],
  );
  const one = [1, 0, 0, 0, 0, 0];
  const two = [1, 1, 0, 0, 0, 0];
  const three = [1, 1, 1, 0, 0, 0];
  for (const form of ["all", "flat", "wall"]) {
    const r = cell(dailyRows, "A1", form);
    assert.deepEqual([r.races, arr(r, "first"), arr(r, "top2"), arr(r, "top3")], [1, one, two, three], `A1 ${form}`);
  }
  assert.equal(cell(dailyRows, "A1", "d2").races, 0);
  // B: 線ちょうどで2コース凹み。コース順に数える（1コースの2号艇が1着）
  for (const form of ["all", "flat", "d2"]) assert.deepEqual(arr(cell(dailyRows, "B1", form), "top3"), three, `B1 ${form}`);
  assert.equal(cell(dailyRows, "B1", "wall").races, 0);
  // C: 線の1つ下は凹みでない。同着 1,1,3 は finish_order の順（1着は艇番の小さい艇だけ）
  assert.equal(cell(dailyRows, "B2", "d2").races, 0);
  const c = cell(dailyRows, "B2", "all");
  assert.deepEqual([arr(c, "first"), arr(c, "top2"), arr(c, "top3")], [one, two, three]);
  // D: 1号艇の級なし → none。完走1艇。finish_order の2・3番目の非完走の艇は数えない
  const d = cell(dailyRows, "none", "all");
  const c3 = [0, 0, 1, 0, 0, 0];
  assert.deepEqual([d.races, arr(d, "first"), arr(d, "top2"), arr(d, "top3")], [1, c3, c3, c3]);
  // 1着の和は着のあるレース数を超えない。どの形も all 以下
  const alls = dailyRows.filter((r) => r.form === "all");
  assert.equal(alls.reduce((s, r) => s + arr(r, "first").reduce((a, b) => a + b, 0), 0), 4);
  for (const r of dailyRows) assert.ok(r.races <= cell(dailyRows, r.boat1_class, "all").races);
});

test("L は着欄・成績コードでも外す、1着の分からないレースは no_winner、級の「-」は none", () => {
  const late = runsOf("x", { st: FLAT }).map((r) => (r.boat_number === 4 ? { ...r, finish_mark: "L", finish_rank: null } : r));
  assert.deepEqual(judgeRace({ finish_order: [1, 2, 3, 4, 5, 6] }, late), { excluded: "flying_or_late" }, "is_late_start が false でも着欄 L");
  const lateCode = runsOf("x", { st: FLAT }).map((r) => (r.boat_number === 6 ? { ...r, finish_code: "L0" } : r));
  assert.deepEqual(judgeRace({ finish_order: [1, 2, 3, 4, 5, 6] }, lateCode), { excluded: "flying_or_late" }, "成績コード L0");
  // 着の列が欠けた（finish_rank が全部 NULL）レースは分母に入れない（率を黙って下げない）
  const noRank = runsOf("x", { st: FLAT, rank: [null, null, null, null, null, null] });
  assert.deepEqual(judgeRace({ finish_order: [1, 2, 3, 4, 5, 6] }, noRank), { excluded: "no_winner" });
  assert.deepEqual(judgeRace({ finish_order: null }, runsOf("x", { st: FLAT })), { excluded: "no_winner" });
  assert.equal(judgeRace({ finish_order: [1, 2, 3, 4, 5, 6] }, runsOf("x", { st: FLAT, cls: "-" })).cls, "none");
});

test("同着 1,2,2,4 は艇番の大きい方が3番目、級の形式の変化は throw", () => {
  const race = { finish_order: [1, 2, 3, 4, 5, 6] };
  const j = judgeRace(race, runsOf("x", { st: FLAT, rank: [1, 2, 2, 4, 5, 6] }));
  assert.deepEqual([j.top2, j.top3], [[1, 1, 0, 0, 0, 0], [1, 1, 1, 0, 0, 0]]);
  assert.equal(boat1ClassOf(null), "none");
  assert.throws(() => boat1ClassOf("C1"), /想定外/);
  assert.throws(() => boat1ClassOf("none"), /想定外/, "文字の none は DB に無い形");
  const { races, runs } = fixture();
  assert.throws(() => tallySlitCourseDay({ raceDate: "2026-12-02", races, runs, computedAt: "t" }), /別の日/);
});

/** 226 を当てた PGlite と、そこへ書く upsert（ON CONFLICT で上書き）。呼びの順を残す */
async function pgIo(days) {
  const db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(SQL_226);
  const calls = [];
  const upsert = async (_client, table, rows, opts) => {
    calls.push({ table, n: rows.length, opts });
    for (const row of rows) {
      const cols = Object.keys(row);
      const vals = cols.map((k) => (typeof row[k] === "object" ? JSON.stringify(row[k]) : row[k]));
      const set = cols.filter((k) => !opts.keyColumns.includes(k)).map((k) => `${k} = EXCLUDED.${k}`);
      await db.query(
        `INSERT INTO ${table}(${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) ON CONFLICT (${opts.onConflict}) DO UPDATE SET ${set.join(",")}`,
        vals,
      );
    }
    return { written: rows.length, error: null };
  };
  const io = {
    readDayRaces: async (_c, date) => days[date]?.races ?? [],
    readDayRuns: async (_c, date) => days[date]?.runs ?? [],
    countDayResults: async (_c, date) => days[date]?.results ?? 0,
    checkFactsCover: async () => {},
    upsert,
  };
  return { db, io, calls };
}

test("毎晩の書き手: 1日40行を1回で書いてから印、RPC の和が手の数えと一致", async () => {
  const { races, runs } = fixture();
  const { db, io, calls } = await pgIo({ [D]: { races, runs, results: 8 } });
  const res = await runSlitCourseDailyJob({ client: {}, today: "2026-12-04", now: new Date("2026-12-04T00:00:00Z"), dryRun: false, io, log: quiet });
  assert.equal(res.outcome, "ok");
  assert.equal(res.rowsParsed, 4);
  assert.equal(res.report.from, "2026-11-27");
  assert.equal(res.report.to, "2026-12-03");
  const dayCalls = calls.filter((c) => c.table === SC_DAILY_TABLE);
  assert.equal(dayCalls.length, 1, "facts のある日だけ、1日1回");
  assert.equal(res.report.empty.length, 6, "facts の無い日は書かない");
  assert.ok(dayCalls.every((c) => c.n === 40 && c.opts.failOnFetchError === true && c.opts.chunkSize === 1));
  const i = calls.findIndex((c) => c.table === SC_DAYS_TABLE);
  assert.equal(calls[i - 1].table, SC_DAILY_TABLE, "印は daily の後");
  assert.deepEqual(calls[i].opts.ignoreColumns, ["computed_at"]);
  const b = (await db.query("SELECT public.get_slit_course_board('all', 90) AS b")).rows[0].b;
  assert.equal(b.days_counted, 1);
  assert.equal(b.days_inconsistent, 0);
  const all = b.forms.find((f) => f.form === "all");
  assert.equal(all.races, 4);
  assert.deepEqual(all.first, [3, 0, 1, 0, 0, 0], "A・B・C の1コースと D の3コース");
  assert.deepEqual(all.top3, [3, 3, 4, 0, 0, 0]);
  const bb = (await db.query("SELECT public.get_slit_course_board('B', NULL) AS b")).rows[0].b;
  assert.equal(bb.forms.find((f) => f.form === "all").races, 2, "B級＝B1＋B2");
});

test("毎晩の書き手: 結果の届き待ち・書きの失敗・0件・facts の欠けで書かない", async () => {
  const { races, runs } = fixture();
  const base = { client: {}, today: "2026-12-04", now: new Date(), dryRun: false, log: quiet };
  // race_results に facts より多い結果 → その日は書かない。ほかの日も無ければ途中
  const pending = await pgIo({ [D]: { races, runs, results: 10 } });
  const p = await runSlitCourseDailyJob({ ...base, io: pending.io });
  assert.deepEqual([p.outcome, p.incomplete, p.report.pending], ["ok", true, [D]]);
  assert.ok(!pending.calls.some((c) => c.table === SC_DAYS_TABLE));
  // 窓の最古の日（11/27）が届き待ちのまま → 次の回で窓から落ちるので error
  const oldest = { races: races.map((r) => ({ ...r, race_id: r.race_id.replace(D, "2026-11-27") })), runs: runs.map((r) => ({ ...r, race_id: r.race_id.replace(D, "2026-11-27") })), results: 10 };
  const dropping = await pgIo({ "2026-11-27": oldest, [D]: { races, runs, results: 8 } });
  const o = await runSlitCourseDailyJob({ ...base, io: dropping.io });
  assert.equal(o.outcome, "error");
  assert.match(o.error, /窓から落ちる/);
  // 書きの失敗は握りつぶさない
  const failing = await pgIo({ [D]: { races, runs, results: 8 } });
  failing.io.upsert = async () => ({ written: 0, error: { message: "boom" } });
  const f = await runSlitCourseDailyJob({ ...base, io: failing.io });
  assert.equal(f.outcome, "error");
  assert.match(f.error, /boom/);
  // 窓に数えたレースが0 → error
  const empty = await pgIo({});
  const e = await runSlitCourseDailyJob({ ...base, io: empty.io });
  assert.equal(e.outcome, "error");
  // facts が窓を埋めていない → error（書かない）
  const cover = await pgIo({ [D]: { races, runs, results: 8 } });
  cover.io.checkFactsCover = async () => {
    throw new Error("race_facts が窓を埋めていない");
  };
  const g = await runSlitCourseDailyJob({ ...base, io: cover.io });
  assert.equal(g.outcome, "error");
  assert.equal(cover.calls.length, 0);
});
