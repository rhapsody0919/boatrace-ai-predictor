#!/usr/bin/env node
/**
 * 会場ページの今節のモーターの取得（src/services/motorQueries9.js の getVenueMeetMotors）が、前節までの走だけを数え、欠場・不成立を分母から除くことを守る（BOA-1744）。
 * 偽の supabase の上で呼ぶ（verifyData/fakeServiceSupabase.js）。本番 DB には繋がない。
 *
 * 守ること（docs/design/venue-meet-motors/plan.md「数の定義」）:
 *   - 対象の機は今節の使用者がいる機（前検 ∪ 今節の出走表）。走は初日の時点の世代の初めから前節まで（今節の走・前の世代の走を入れない）
 *   - 分母は、結果の出たレースで進入コースのある走（欠場は除く、不成立は除く、失格等の着の無い走は入れる）
 *   - 1回の返す行が1000で切れても走を取りこぼさない
 *   - 級は今節の出走表、無ければ racer_profiles（"A1級" の「級」を外す）。今日の出番は今日の出走表から
 *   - 世代が分からなければ state は noGeneration。取得の失敗は例外のまま（データなしにしない）
 */
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";

registerFakeServiceSupabase();
installLocalStorage();
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};
console.log = console.warn = console.error = () => {};

const V = 13;
const MEET = "2026-09-25";
const TODAY = "2026-09-28";
const day = (n) => new Date(Date.UTC(2026, 7, 1) + n * 86400000).toISOString().slice(0, 10);
const rid = (d, no) => `${d}-${V}-${String(no).padStart(2, "0")}`;
// 7/22〜9/24 の毎日12レース。号機は 11〜22 を (日+R+艇) で回す。7/31 より前は前の世代
const races = [];
const entries = [];
const results = [];
for (let n = -10; n <= 54; n += 1) {
  for (let no = 1; no <= 12; no += 1) {
    const id = rid(day(n), no);
    races.push({ race_id: id, race_date: day(n), venue_code: V });
    const row = { race_id: id, race_status: null };
    for (let boat = 1; boat <= 6; boat += 1) {
      entries.push({ race_id: id, boat_number: boat, motor_number: 11 + ((n + no + boat) % 12), racer_id: 9000 + boat, grade: "B2" });
      row[`rank${boat}`] = boat; // 着は艇番の順
      row[`actual_course_${boat}`] = boat;
    }
    // R2 は6号艇が欠場（進入コースが無い。着も無い）、R3 は不成立、R4 は6号艇が失格（着が無いが進入コースはある）
    if (no === 2) [row.rank6, row.actual_course_6] = [null, null];
    if (no === 3) row.race_status = "no_race";
    if (no === 4) row.rank6 = null;
    results.push(row);
  }
}
// 今節（9/25〜）の今日の出走表: 1R に 11〜16号機、2R に 17〜22号機
const meetEntries = Array.from({ length: 12 }, (_, k) => ({
  race_id: rid(TODAY, k < 6 ? 1 : 2), boat_number: (k % 6) + 1, motor_number: 11 + k, racer_id: 5000 + k,
  player_name: `選手${k + 1}`, grade: k === 0 ? "A1" : "B1", motor_2rate: 30,
}));
// 今節の9/25〜27 の走（数えてはならない）: 号機 11〜22 にその節の選手が乗り、11号機が毎回1着
for (const d of ["2026-09-25", "2026-09-26", "2026-09-27"]) {
  for (const no of [1, 2]) {
    const id = rid(d, no);
    races.push({ race_id: id, race_date: d, venue_code: V });
    const row = { race_id: id, race_status: null };
    for (let boat = 1; boat <= 6; boat += 1) {
      const k = (no - 1) * 6 + boat - 1;
      entries.push({ race_id: id, boat_number: boat, motor_number: 11 + k, racer_id: 5000 + k, grade: k === 0 ? "A1" : "B1" });
      row[`rank${boat}`] = boat;
      row[`actual_course_${boat}`] = boat;
    }
    results.push(row);
  }
}
const tables = {
  venue_motor_stats: [],
  venue_motor_start_dates: [
    { venue_code: V, start_date: day(-1) },
    { venue_code: V, start_date: "2026-10-20" },
  ],
  // 前検の 23号機の選手（5099）は今節まだ走っていない → racer_profiles の級
  motor_pretest_stats: [...meetEntries, { racer_id: 5099, motor_number: 23 }].map((e) => ({ venue_code: V, race_date: "2026-09-24", racer_id: e.racer_id, motor_number: e.motor_number, motor_2rate: 30, pretest_time: 6.7 })),
  race_entries: [...entries, ...meetEntries],
  races,
  race_results: results,
  racer_profiles: [{ racer_id: 5099, name: "選手99", grade_at_scrape: "A2級" }],
};
setFakeSupabase(createFakeSupabase(tables, { scramble: true, project: true, maxRows: 1000 }));
const { getVenueMeetMotors } = await import("../../src/services/motorQueries9.js");
const { clearCache } = await import("../../src/services/core.js");

const got = await getVenueMeetMotors(V, MEET, TODAY);
check("state は ok", got.state === "ok", got.state);
check("対象は今節の13機（前検だけの23号機を含む）", got.motors?.length === 13, String(got.motors?.length));
check("起点は世代の初めの日（前の世代を入れない）", got.since === day(-1), got.since);
check("月は起点の月から前節の月まで", got.months?.join(",") === "2026-07,2026-08,2026-09", got.months?.join(","));

// 期待: 世代の初め〜前節（初日より前）の走から、欠場・不成立を除いた走数と、着が2以内の割合
for (const m of got.motors ?? []) {
  const own = entries.filter((e) => e.motor_number === m.motor && e.race_id >= day(-1) && e.race_id < MEET);
  const counted = own.filter((e) => {
    const r = results.find((x) => x.race_id === e.race_id);
    return r.race_status !== "no_race" && r[`actual_course_${e.boat_number}`] != null;
  });
  const top2 = counted.filter((e) => {
    const r = results.find((x) => x.race_id === e.race_id);
    return [1, 2].some((k) => r[`rank${k}`] === e.boat_number);
  });
  check(`${m.motor}号機の走数（欠場・不成立を除く、失格は入れる）`, m.runs === counted.length, `${m.runs} != ${counted.length}`);
  const want = counted.length === 0 ? null : (100 * top2.length) / counted.length;
  check(`${m.motor}号機の2連率（走が無ければ null）`, want === null ? m.rate2 === null : Math.abs(m.rate2 - want) < 1e-9, String(m.rate2));
}
check("1000行で切れても走を取りこぼさない（走数の合計）", (got.motors ?? []).reduce((a, m) => a + m.runs, 0) > 1000);

const m11 = got.motors?.find((m) => m.motor === 11);
const m23 = got.motors?.find((m) => m.motor === 23);
check("級は今節の出走表から", m11?.grade === "A1", m11?.grade);
check("今節まだ走っていない選手の級は racer_profiles から（級を外す）", m23?.grade === "A2", m23?.grade);
check("今節の走は数えない（11号機の走数は前節までの分だけ）", m11?.runs === entries.filter((e) => e.motor_number === 11 && e.race_id >= day(-1) && e.race_id < MEET).length - entries.filter((e) => e.motor_number === 11 && e.race_id >= day(-1) && e.race_id < MEET && (e.race_id.endsWith("-03") || (e.race_id.endsWith("-02") && e.boat_number === 6))).length);
check("今日の出番（1R の1号艇）", JSON.stringify(m11?.slots) === JSON.stringify([{ raceNumber: 1, boat: 1 }]), JSON.stringify(m11?.slots));
check("月末の通算は3つの率ぶん", m11 && ["rate1", "rate2", "rate3"].every((k) => m11.monthly[k].length === 3));

// 世代が分からない会場
clearCache();
const noGen = await getVenueMeetMotors(V, "2026-07-01", TODAY);
check("初日の時点の世代が無ければ noGeneration", noGen.state === "noGeneration", noGen.state);

// 取得の失敗は例外のまま
clearCache();
setFakeSupabase({
  from: () => {
    throw new Error("e2e-fail");
  },
});
let threw = false;
try {
  await getVenueMeetMotors(V, MEET, TODAY);
} catch {
  threw = true;
}
check("取得の失敗は例外（データなしにしない）", threw);

if (failures.length > 0) {
  process.stderr.write(`❌ verify-venue-meet-motors-query: ${failures.length}件\n${failures.join("\n")}\n`);
  process.exit(1);
}
process.stdout.write("✅ verify-venue-meet-motors-query: 前節までの走・分母（欠場・不成立を除く）・級・今日の出番は設計どおり\n");
