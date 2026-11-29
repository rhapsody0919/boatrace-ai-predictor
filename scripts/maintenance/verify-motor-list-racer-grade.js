#!/usr/bin/env node
/**
 * モータ情報タブの一覧で、選手名の横に出走表の級（A1〜B2）のバッジを出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「モータータブの選手名のところに級がないので付け足して」）:
 *   - 一覧の行の選手名のセルに、その行の級のバッジ（RacerGradeBadge、racer-grade-<級>）を出す
 *   - 級が無い行（null）にはバッジを出さず、選手名だけ
 *   - 一覧の行の取得（fetchMotorEntryRows）が race_entries の grade を読み、キャッシュの版を上げている
 *     （級の無い旧版のキャッシュを最長7日読まない）
 */
import { readFileSync } from "node:fs";
import { drawMotor } from "./verifyData/motor-tab-readability-render.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const NAMES = ["山田 太郎", "佐々木一二三", "林誠", "長谷川大輔", "中村優", "渡辺昇"];
const GRADES = ["A1", "B1", "A2", "B2", null, "B1"];
const breakdown = NAMES.map((name, i) => ({
  race_id: "2026-11-28-02-06",
  boat_number: i + 1,
  motor_number: 10 + i,
  player_name: name,
  grade: GRADES[i],
  rate_source: "recalc",
  official_2rate: 30,
  motor_2rate: 30,
  motor_3rate: 45,
  pretest_time: 6.6,
  sample_count: 40,
  power_index: 0,
  race_count: null,
  first_place_count: null,
  final_count: null,
  championship_count: null,
}));

const cells = await drawMotor(
  { breakdown, selectedRace: "2026-11-28-02-06", selectedVenue: 2 },
  (c) =>
    [...c.querySelectorAll("tr.motor-ranking-row")].map((tr) => {
      const td = tr.querySelectorAll("td")[1];
      const badge = td.querySelector(".racer-grade-badge");
      return {
        text: td.textContent.replace(/\s+/g, ""),
        badge: badge?.textContent ?? null,
        cls: badge?.className ?? null,
      };
    }),
);

check("一覧に6行ある", cells.length === 6);
check(
  "級のある行は、選手名（空白を詰める）の後に級のバッジ（racer-grade-<級>）",
  [0, 1, 2, 3, 5].every(
    (i) =>
      cells[i].text === `${NAMES[i].replace(/\s+/g, "")}${GRADES[i]}` &&
      cells[i].badge === GRADES[i] &&
      cells[i].cls === `racer-grade-badge racer-grade-${GRADES[i].toLowerCase()}`,
  ),
);
check(
  "級が無い行（null）はバッジを出さず、選手名だけ",
  cells[4].badge === null && cells[4].text === "中村優",
);

const src = readFileSync(new URL("../../src/services/motorQueries3.js", import.meta.url), "utf8");
const fetchRows = src.slice(src.indexOf("async function fetchMotorEntryRows"));
const select = fetchRows.slice(0, fetchRows.indexOf(".eq("));
check(
  "一覧の行の取得が race_entries の grade を読み、キャッシュの版が v12 以上",
  /\bgrade\b/.test(select) &&
    Number(src.match(/race-motor-breakdown-v(\d+)-/)?.[1]) >= 12,
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nモータ情報タブの一覧の選手の級: すべて OK");
