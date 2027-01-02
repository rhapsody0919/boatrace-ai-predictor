#!/usr/bin/env node
/**
 * 会場の画面の「今節のモーター」の読みに、下の読みまで控えを持たず失敗を throw する本体があり、旧い入口は控えを使うことを守る
 *
 * ADR-0126。取得は偽の fetch が返す。DB・.env は要らない。使い方: node scripts/maintenance/verify-venue-motor-reads-uncached.js
 */
import { createServer } from "vite";

const failures = [];
function check(label, ok, detail = "") {
  if (!ok) failures.push(label);
  console.log([ok ? "OK  " : "FAIL", label, ok ? "" : detail].join(" ").trimEnd());
}
const rejects = (promise) => promise.then(() => false, () => true);

Object.assign(process.env, { VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" });
const log = console.log;
console.log = (...args) => (String(args[0]).startsWith("[Cache") ? undefined : log(...args));
console.error = () => {};
console.warn = () => {};

const entry = { race_id: "2027-01-01-05-01", race_date: "2027-01-01", boat_number: 1, racer_id: 4001, motor_number: 11, motor_2rate: 40, player_name: "山田 太郎", grade: "A1" };
const tables = {
  motor_pretest_stats: [{ race_date: "2027-01-01", racer_id: 4001, motor_number: 11, motor_2rate: 40, pretest_time: 6.7 }],
  race_entries: [entry],
  venue_motor_start_dates: [{ start_date: "2026-05-01" }],
  races: [{ race_id: "2026-12-01-05-01", race_date: "2026-12-01" }, { race_id: "2027-01-01-05-01", race_date: "2027-01-01" }],
  race_results: [{ race_id: "2026-12-01-05-01", rank1: 1, actual_course_1: 1, race_status: null }],
  race_series: [{ end_date: "2026-12-03" }],
};
const urls = [];
let down = "";
let nothing = "";
globalThis.fetch = async (input) => {
  const url = decodeURIComponent(String(input?.url ?? input));
  urls.push(url);
  const table = /rest\/v1\/(\w+)/.exec(url)?.[1];
  // 本文が null の 5xx の代わり（supabase-js は例外にせず data: null を返す）
  if (table && table === nothing) return new Response("null", { status: 200, headers: { "content-type": "application/json" } });
  const status = down && table === down ? 400 : 200;
  // 走の集計の出走表（レースの一覧で絞る問い合わせ）は、過去のレースの行を返す
  const past = table === "race_entries" && url.includes("race_id=in.") ? [{ race_id: "2026-12-01-05-01", boat_number: 1, motor_number: 11 }] : null;
  return new Response(JSON.stringify(status === 200 ? (past ?? tables[table] ?? []) : { message: "down" }), { status, headers: { "content-type": "application/json" } });
};
const reads = (table) => urls.filter((url) => url.includes(`rest/v1/${table}?`)).length;

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  const { fetchVenueMotorList, getVenueMotorList } = await load("src/services/motorQueries4.js");
  const { fetchVenueMeetMotors, getVenueMeetMotors } = await load("src/services/motorQueries9.js");
  const { readRacesForVenueSince, getRacesForVenueSince } = await load("src/services/motorQueries.js");

  const before = await readRacesForVenueSince(5, "2026-05-01", "2027-01-01-05-00");
  check("節より前のレースだけ返す", before.map((r) => r.race_id).join() === "2026-12-01-05-01", JSON.stringify(before));
  const withTarget = await readRacesForVenueSince(5, "2026-05-01", "2027-01-01-05-01", { includeTarget: true });
  check("対象を含める指定では、そのレースまで返す", withTarget.length === 2);

  urls.length = 0;
  const meet = await fetchVenueMeetMotors(5, "2027-01-01", "2027-01-01");
  await fetchVenueMeetMotors(5, "2027-01-01", "2027-01-01");
  check("今節のモーター: 本体は下の読みまで控えない", reads("races") === 2 && reads("motor_pretest_stats") === 4, urls.join("\n"));
  check("今節のモーター: 節より前の走を畳む", meet.state === "ok" && meet.since === "2026-12-01" && meet.motors[0].motor === 11 && meet.motors[0].runs === 1 && meet.motors[0].grade === "A1", JSON.stringify(meet));

  await getVenueMotorList(5);
  await getRacesForVenueSince(5, "2026-05-01", "2027-01-01-05-00");
  urls.length = 0;
  const kept = await getVenueMeetMotors(5, "2027-01-01", "2027-01-01");
  check("旧い入口は、控えてある一覧とレースを使う", reads("motor_pretest_stats") === 0 && reads("races") === 0, urls.join("\n"));
  check("旧い入口と本体の返りは同じ", JSON.stringify(kept) === JSON.stringify(meet), JSON.stringify([meet, kept]));
  urls.length = 0;
  await getVenueMeetMotors(5, "2027-01-01", "2027-01-01");
  check("旧い入口は控える", urls.length === 0);

  down = "motor_pretest_stats";
  check("一覧の失敗は本体が throw", await rejects(fetchVenueMotorList(6)));
  check("今節のモーターの失敗は本体が throw", await rejects(fetchVenueMeetMotors(6, "2027-01-01", "2027-01-01")));
  const failed = await getVenueMotorList(6);
  check("一覧の旧い入口は失敗を値で返す", failed.state === "error" && failed.fetchFailed === true, JSON.stringify(failed));
  check("今節のモーターの旧い入口は throw", await rejects(getVenueMeetMotors(6, "2027-01-01", "2027-01-01")));
  down = "";
  check("一覧の旧い入口は失敗を控えない", (await getVenueMotorList(6)).state === "ok");

  // 本文が null の応答は、0件にせず失敗にする。0件（[]）は失敗にしない
  tables.motor_pretest_stats.push({ race_date: "2027-01-01", racer_id: 4002, motor_number: 12, motor_2rate: 30, pretest_time: 6.8 });
  for (const table of ["venue_motor_stats", "motor_pretest_stats", "race_entries", "racer_profiles", "venue_motor_start_dates", "races", "race_results", "race_series"]) {
    nothing = table;
    check(`${table} の本文が null なら、本体は throw`, await rejects(fetchVenueMeetMotors(5, "2027-01-01", "2027-01-01")));
  }
  nothing = "venue_motor_stats";
  const noStats = await getVenueMotorList(7);
  check("null の本文は、旧い入口でも取得の失敗", noStats.state === "error", JSON.stringify(noStats));
  nothing = "";
  for (const table of Object.keys(tables)) tables[table] = [];
  const empty = await fetchVenueMeetMotors(8, "2027-01-01", "2027-01-01");
  check("0件は失敗にしない", empty.state === "noGeneration" && (await getVenueMotorList(8)).state === "ok", JSON.stringify(empty));
} finally {
  await vite.close();
}
process.exit(failures.length ? 1 : 0);
