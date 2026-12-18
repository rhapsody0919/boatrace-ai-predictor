#!/usr/bin/env node
/**
 * 会場ページの今節のモーターの取得（src/services/motorQueries9.js の getVenueMeetMotors）が、推移の図の点を「各節の終わりの通算」で返すことを守る（オーナー決定 2026-12-18「案E」）。
 * 偽の supabase の上で呼ぶ（verifyData/fakeServiceSupabase.js）。本番 DB には繋がない。
 *
 * 守ること（決まり motor-trend-window.md「公式の累積を節ごとの点で」）:
 *   - meetEnds は race_series の end_date のうち、世代の初め以降で今節の初日より前に終わった節だけ（今節・前の世代の節を入れない）。昇順
 *   - perMeet は各機の、その節の最終日までの通算（走数が30未満の節は null）。1機の値は、走を自分で数え直した値と一致する
 *   - 節の取得の失敗は例外のまま（データなしにしない）は query 側の検査が守る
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
const TODAY = "2026-09-26";
const day = (n) => new Date(Date.UTC(2026, 7, 1) + n * 86400000).toISOString().slice(0, 10);
const rid = (d, no) => `${d}-${V}-${String(no).padStart(2, "0")}`;
// 世代の初め（8/1）〜9/24 の毎日2レース。号機は 11〜16 を (日+R+艇) で回す。着は艇番の順
const GEN = day(0);
const races = [];
const entries = [];
const results = [];
for (let n = -5; n <= 54; n += 1) {
  for (let no = 1; no <= 2; no += 1) {
    const id = rid(day(n), no);
    races.push({ race_id: id, race_date: day(n), venue_code: V });
    const row = { race_id: id, race_status: null };
    for (let boat = 1; boat <= 6; boat += 1) {
      entries.push({ race_id: id, boat_number: boat, motor_number: 11 + ((n + no + boat) % 6), racer_id: 9000 + boat, grade: "B2" });
      row[`rank${boat}`] = boat;
      row[`actual_course_${boat}`] = boat;
    }
    results.push(row);
  }
}
const meetEntries = Array.from({ length: 6 }, (_, k) => ({
  race_id: rid(TODAY, 1), boat_number: k + 1, motor_number: 11 + k, racer_id: 5000 + k, player_name: `選手${k + 1}`, grade: "B1", motor_2rate: 30,
}));
const series = (start, end) => ({ venue_code: V, start_date: start, end_date: end, title: "節", grade: "ippan", total_days: 6, class_code: "ippan", kind: "ippan" });
const tables = {
  venue_motor_stats: [],
  venue_motor_start_dates: [{ venue_code: V, start_date: GEN }],
  motor_pretest_stats: meetEntries.map((e) => ({ venue_code: V, race_date: "2026-09-24", racer_id: e.racer_id, motor_number: e.motor_number, motor_2rate: 30, pretest_time: 6.7 })),
  race_entries: [...entries, ...meetEntries],
  races,
  race_results: results,
  racer_profiles: [],
  race_series: [
    series("2026-07-25", "2026-07-30"), // 前の世代の節（入れない）
    series("2026-08-05", "2026-08-10"),
    series("2026-08-20", "2026-08-25"),
    series("2026-09-10", "2026-09-15"),
    series(MEET, "2026-09-30"), // 今節（入れない）
  ],
};
setFakeSupabase(createFakeSupabase(tables, { scramble: true, project: true, maxRows: 1000 }));
const { getVenueMeetMotors } = await import("../../src/services/motorQueries9.js");

const got = await getVenueMeetMotors(V, MEET, TODAY);
check("state は ok", got.state === "ok", got.state);
check("節の最終日は世代の初め以降・今節より前の3節を昇順で（前の世代の節・今節を入れない）", JSON.stringify(got.meetEnds) === JSON.stringify(["2026-08-10", "2026-08-25", "2026-09-15"]), JSON.stringify(got.meetEnds));

// 期待: 機ごとに、世代の初め〜その節の最終日の走を数え直す（全レース進入コースあり・成立）。走数が30未満は null、2連率は着1・2の割合
for (const m of got.motors ?? []) {
  const want = (got.meetEnds ?? []).map((end) => {
    const own = entries.filter((e) => e.motor_number === m.motor && e.race_id.slice(0, 10) >= GEN && e.race_id.slice(0, 10) <= end);
    if (own.length < 30) return null;
    return (100 * own.filter((e) => e.boat_number <= 2).length) / own.length;
  });
  const have = m.perMeet?.rate2 ?? [];
  check(`${m.motor}号機の節ごとの2連率の長さ`, have.length === want.length, String(have.length));
  want.forEach((w, i) => {
    const ok = w === null ? have[i] === null : have[i] !== null && Math.abs(have[i] - w) < 1e-9;
    check(`${m.motor}号機の${got.meetEnds[i]}までの2連率`, ok, `${have[i]} != ${w}`);
  });
  check(`${m.motor}号機は3つの率ぶん持つ`, ["rate1", "rate2", "rate3"].every((k) => m.perMeet?.[k]?.length === want.length));
}
check("最初の節は走が足りず null の機がある（点が出る節が機で違う）", (got.motors ?? []).some((m) => m.perMeet.rate2[0] === null));
check("最後の節は点のある機がある", (got.motors ?? []).some((m) => m.perMeet.rate2.at(-1) !== null));

if (failures.length > 0) {
  process.stderr.write(`${failures.map((f) => `  - ${f}`).join("\n")}\n`);
  process.exit(1);
}
process.stdout.write("✅ verify-venue-meet-motors-meets: 推移の点は各節の最終日までの通算（走数30未満は null、今節・前の世代の節は入れない）\n");
