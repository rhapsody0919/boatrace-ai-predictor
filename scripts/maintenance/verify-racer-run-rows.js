#!/usr/bin/env node
/**
 * 選手の走ごとの行（src/pure/racerRunRows.js）の作り方。race_id から日付・会場・R、rankN（その着の艇番）から着順、本番ST の行から進入と着の記号。
 * T-27・T-24 を日平均から走ごとの実際の値へ作り直す取得の下ごしらえ。DB 接続は不要
 */
import { finishRankOf, runRowsOf } from "../../src/pure/racerRunRows.js";

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};

check("着順は rankN の中の艇番の位置", finishRankOf({ rank1: 3, rank2: 1, rank3: 2 }, 1) === 2);
check("1〜6着にいなければ null", finishRankOf({ rank1: 3, rank2: 1 }, 5) === null);
check("結果が無ければ null", finishRankOf(undefined, 1) === null);

const rows = runRowsOf(
  [
    { race_id: "2026-10-12-06-09", boat_number: 1 },
    { race_id: "2026-09-05-02-03", boat_number: 4 },
    { race_id: "2026-11-01-18-12", boat_number: 2 },
  ],
  {
    results: [
      { race_id: "2026-10-12-06-09", rank1: 2, rank2: 3, rank3: 4, rank4: 1 },
      { race_id: "2026-09-05-02-03", rank1: 4 },
    ],
    starts: [
      { race_id: "2026-10-12-06-09", boat_number: 1, entry_course: 1, finish_mark: "4", start_timing: "0.12" },
      { race_id: "2026-09-05-02-03", boat_number: 4, entry_course: 3, finish_mark: null, is_flying: false },
      { race_id: "2026-11-01-18-12", boat_number: 2, entry_course: 2, finish_mark: null, is_flying: true },
    ],
  },
);
check("古い順", rows.map((r) => r.raceId).join() === "2026-09-05-02-03,2026-10-12-06-09,2026-11-01-18-12", JSON.stringify(rows.map((r) => r.raceId)));
const [a, b, c] = rows;
check("日付・会場・R", a.date === "2026-09-05" && a.venueCode === 2 && a.raceNo === 3, JSON.stringify(a));
check("艇番と進入（枠なりでない）", a.boatNumber === 4 && a.entryCourse === 3, JSON.stringify(a));
check("着順", a.finishRank === 1 && b.finishRank === 4, `${a.finishRank} ${b.finishRank}`);
check("結果の無い走は着順 null", c.finishRank === null);
check("記号が無いフライングは F", c.finishMark === "F", String(c.finishMark));
check("公式の記号はそのまま", b.finishMark === "4", String(b.finishMark));
check("本番ST は数で", b.startTiming === 0.12 && b.isFlying === false, `${b.startTiming} ${b.isFlying}`);
check("フライングは isFlying", c.isFlying === true && c.startTiming === null, `${c.startTiming} ${c.isFlying}`);
check("本番ST の行が無ければ進入 null", runRowsOf([{ race_id: "2026-09-05-02-03", boat_number: 1 }])[0].entryCourse === null);

if (failures.length > 0) {
  console.error(`verify-racer-run-rows: NG\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-racer-run-rows: OK");
