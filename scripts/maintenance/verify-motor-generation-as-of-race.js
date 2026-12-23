#!/usr/bin/env node
/**
 * verify-motor-generation-as-of-race.js — 過去の日のレースに、入替の後の世代の開始日を
 * 渡さない（BOA-1776）。
 *
 * 以前の getMotorGenerationStart(venueCode) は日付を取らず最新の世代の開始日を返した。
 * 会場のモーター入替の後、過去の日のレースでは範囲が「開始日以降かつレース日以前」と
 * 逆転して0行になり、モーターの表が空になった。レースの日以前で最新の開始日を選ぶ。
 * 1. 純関数 motorGenerationStartForRace: 過去日・入替日の当日・今日・履歴より古い日・日付なし・行なし
 * 2. getMotorGenerationStart を偽の supabase 上で、日付の違う呼び出しが互いのキャッシュを汚さないこと
 */

import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";
import { motorGenerationStartForRace } from "../../src/pure/motorGenerationForRace.js";

registerFakeServiceSupabase();
const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const rows = [
  { start_date: "2026-12-10" },
  { start_date: "2025-12-01" },
  { start_date: "2026-03-01" },
];

check(
  "過去日（入替の前）は、その日以前で最新の開始日",
  motorGenerationStartForRace(rows, "2026-09-29") === "2026-03-01",
);
check(
  "race_id を渡してもレースの日で選ぶ",
  motorGenerationStartForRace(rows, "2026-09-29-15-12") === "2026-03-01",
);
check(
  "入替日の当日は新しい世代",
  motorGenerationStartForRace(rows, "2026-12-10") === "2026-12-10",
);
check(
  "入替日の前日は前の世代",
  motorGenerationStartForRace(rows, "2026-12-09") === "2026-03-01",
);
check(
  "今日（入替の後）は最新の世代",
  motorGenerationStartForRace(rows, "2026-12-22") === "2026-12-10",
);
check(
  "履歴より古い日は最新の開始日（呼び手が入替前と判定する従来の形）",
  motorGenerationStartForRace(rows, "2025-06-01") === "2026-12-10",
);
check(
  "日付なしは最新",
  motorGenerationStartForRace(rows) === "2026-12-10" &&
    motorGenerationStartForRace(rows, null) === "2026-12-10",
);
check(
  "行が無ければ null",
  motorGenerationStartForRace([], "2026-09-29") === null &&
    motorGenerationStartForRace(null, null) === null,
);

const fake = setFakeSupabase(createFakeSupabase({}, { scramble: true }));
installLocalStorage({ inspectable: true });
const { getMotorGenerationStart } =
  await import("../../src/services/motorQueries.js");
fake.reset({
  venue_motor_start_dates: [
    { venue_code: 15, start_date: "2026-03-01" },
    { venue_code: 15, start_date: "2026-12-10" },
    { venue_code: 16, start_date: "2027-01-01" },
  ],
});
const got = [
  await getMotorGenerationStart(15, "2026-09-29-15-12"),
  await getMotorGenerationStart(15, "2026-12-10"),
  await getMotorGenerationStart(15),
  await getMotorGenerationStart(15, "2026-09-29"),
];
check(
  "getMotorGenerationStart: 日付ごとに選び、先に呼んだ日付のキャッシュに引きずられない",
  JSON.stringify(got) ===
    JSON.stringify(["2026-03-01", "2026-12-10", "2026-12-10", "2026-03-01"]),
);

if (failures.length) {
  console.error(`\n${failures.length} 件失敗`);
  process.exit(1);
}
