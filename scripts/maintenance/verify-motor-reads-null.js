#!/usr/bin/env node
/**
 * モーターの読みが、表の本文が null の応答（supabase-js が例外にしない 5xx）を0件にせず失敗にし、0件（[]）は失敗にしないことを守る
 *
 * ADR-0089 決定5・0126。取得は偽の fetch が返す。DB・.env は要らない。使い方: node scripts/maintenance/verify-motor-reads-null.js
 */
import { createServer } from "vite";

const day = "2027-01-01";
const raceRow = (date) => ({ race_id: `${date}-05-01`, race_date: date, boat_number: 1, racer_id: 4001, motor_number: 11, player_name: "山田 太郎", grade: "A1" });
// 選手 4002 は出走表に無い（名前と級を racer_profiles から引く場面）
const pretest = [4001, 4002].map((racer_id, i) => ({ race_date: day, racer_id, motor_number: 11 + i, motor_2rate: 40, pretest_time: 6.7 }));
const rows = {
  motor_pretest_stats: pretest,
  race_entries: [raceRow(day)],
  venue_motor_stats: [{ scraped_date: day, motor_number: 11, top2_rate: 40, race_count: 10 }],
  venue_motor_start_dates: [{ start_date: "2026-05-01" }],
  races: [raceRow("2026-12-01")],
  race_results: [{ race_id: "2026-12-01-05-01", rank1: 1, actual_course_1: 1, race_status: null }],
  race_series: [{ end_date: "2026-12-03" }],
  racer_profiles: [{ racer_id: 4002, name: "佐藤 花子", grade_at_scrape: "B1級" }],
};
let nulled = "";
let everyEmpty = false;
const reply = (input) => {
  const table = /rest\/v1\/(\w+)/.exec(decodeURIComponent(String(input?.url ?? input)))?.[1];
  const body = table === nulled ? null : everyEmpty ? [] : (rows[table] ?? []);
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
};
const asked = [];
globalThis.fetch = async (input) => {
  asked.push(decodeURIComponent(String(input?.url ?? input)));
  return reply(input);
};

Object.assign(process.env, { VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" });
const print = console.log;
console.log = () => {};
console.error = console.warn = () => {};
const outcomes = [];
const expect = (label, ok) => {
  outcomes.push(ok);
  print(`${ok ? "OK  " : "FAIL"} ${label}`);
};

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ configFile: false, envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
// パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
const { fetchVenueMeetMotors } = await vite.ssrLoadModule("/src/services/motorQueries9.js");
const { getVenueMotorList } = await vite.ssrLoadModule("/src/services/motorQueries4.js");
const { fetchVenueMotorSnapshot } = await vite.ssrLoadModule("/src/services/motorQueries3.js");
const { readRacesForVenueSince } = await vite.ssrLoadModule("/src/services/motorQueries.js");
const { requireRows } = await vite.ssrLoadModule("/src/services/core.js");
const thrown = (promise) => promise.then(() => false, () => true);

const meet = await fetchVenueMeetMotors(5, day, day);
expect("全部の表が読めれば、今節のモーターが出る", meet.state === "ok" && meet.motors.length === 2);
expect("配列はそのまま返す", requireRows(rows.races, "races") === rows.races);
const snapshot = await fetchVenueMotorSnapshot(5);
expect("1基の会場のモーター成績が読める", snapshot.state === "ok" && snapshot.rows.length === 1);
asked.length = 0;
const before = await readRacesForVenueSince(5, "2026-05-01", `${day}-05-00`);
expect("会場のレースは、対象の日までを読んで、対象より前だけ返す", before.length === 1 && asked[0].includes("race_date=lte.2027-01-01"));
for (nulled of Object.keys(rows)) expect(`${nulled} の本文が null なら、今節のモーターは失敗`, await thrown(fetchVenueMeetMotors(5, day, day)));
nulled = "venue_motor_stats";
expect("会場のモーター成績の本体も失敗", await thrown(fetchVenueMotorSnapshot(5)));
const old = await getVenueMotorList(7);
expect("一覧の旧い入口は取得の失敗", old.state === "error" && old.fetchFailed === true);
nulled = "races";
expect("会場のレースの読みも失敗", await thrown(readRacesForVenueSince(5, "2026-05-01")));
nulled = "";
everyEmpty = true;
const none = await fetchVenueMeetMotors(8, day, day);
expect("0件は失敗にしない", none.state === "noGeneration" && (await getVenueMotorList(8)).state === "ok" && (await fetchVenueMotorSnapshot(8)).state === "empty");
await vite.close();
process.exit(outcomes.every(Boolean) ? 0 : 1);
