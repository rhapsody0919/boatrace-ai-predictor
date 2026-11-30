#!/usr/bin/env node
/**
 * モータ情報タブの一覧で、選手名の横に出走表の級（A1〜B2）のバッジを出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「モータータブの選手名のところに級がないので付け足して」）:
 *   - 一覧の行の選手名のセルに、その行の級のバッジ（RacerGradeBadge、racer-grade-<級>）を出す
 *   - 名前は span[translate="no"] に名前だけで入れる（e2e/smoke/race-detail-basic-1.spec.js の名前の照合がそこだけを読む）
 *   - 級が無い行（null）にはバッジを出さず、選手名だけ
 *   - 一覧の行の取得（getRaceMotorBreakdown）が race_entries の grade を読み、行に級を載せる
 *     （偽の DB は select で頼んだ列だけ返すので、grade を頼まなければ級が落ちる）
 */
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";

// サービス層（src/services）を import する前に、supabaseClient を偽へ差し替える
registerFakeServiceSupabase();
installLocalStorage();
// 描く道具（renderJsx）は後から自分の module hooks を登録するので、その前にサービス層を読み込んで偽を掴ませる
const { getRaceMotorBreakdown } = await import("../../src/services/motorQueries3.js");
const { drawMotor } = await import("./verifyData/motor-tab-readability-render.js");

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
        name: td.querySelector(':scope > span[translate="no"]')?.textContent ?? null,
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
  "名前は span[translate=\"no\"] に名前（空白を詰める）だけで入る",
  cells.every((c, i) => c.name === NAMES[i].replace(/\s+/g, "")),
);
check(
  "級が無い行（null）はバッジを出さず、選手名だけ",
  cells[4].badge === null && cells[4].text === "中村優",
);

// 取得: 出走表（race_entries）の行から一覧の行を作る。会場を渡さない形は出走表の行をそのまま返す
const entries = GRADES.map((grade, i) => ({
  race_id: "2026-11-20-02-06",
  boat_number: i + 1,
  player_name: NAMES[i],
  grade,
  racer_id: 4000 + i,
  motor_number: 10 + i,
  motor_2rate: 30,
  motor_3rate: 45,
}));
setFakeSupabase(createFakeSupabase({ race_entries: entries }, { project: true }));
const { rows } = await getRaceMotorBreakdown("2026-11-20-02-06");
check(
  "一覧の行の取得が race_entries の grade を読み、行に級を載せる",
  rows.length === 6 && rows.every((r, i) => r.grade === GRADES[i]),
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nモータ情報タブの一覧の選手の級: すべて OK");
