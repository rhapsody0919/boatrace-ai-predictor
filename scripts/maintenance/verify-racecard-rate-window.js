// 出走表の勝率・2連率・3連率の集計の窓（racecardRateWindowOf）が、公式の算出期間（全国は節の初日の月を含む6か月、当地は2年前の1月1日から）どおりかを守る
import { racecardRateWindowOf } from "../../src/pure/racecardRateWindow.js";

const cases = [
  // 照合した2レース（official-data-spec 2026-12-12）
  ["2026-12-01", { nationalFrom: "2026-07-01", localFrom: "2024-01-01" }],
  ["2026-12-09", { nationalFrom: "2026-07-01", localFrom: "2024-01-01" }],
  // 年をまたぐ（1〜5月の節は前の年から）
  ["2026-03-15", { nationalFrom: "2025-10-01", localFrom: "2024-01-01" }],
  ["2026-05-31", { nationalFrom: "2025-12-01", localFrom: "2024-01-01" }],
  ["2026-06-01", { nationalFrom: "2026-01-01", localFrom: "2024-01-01" }],
  ["2027-01-02", { nationalFrom: "2026-08-01", localFrom: "2025-01-01" }],
  // 形の違う入力は null
  [null, null],
  ["2026-12", null],
];

const failures = [];
for (const [input, expected] of cases) {
  const got = racecardRateWindowOf(input);
  if (JSON.stringify(got) !== JSON.stringify(expected)) {
    failures.push(`${input}: 期待 ${JSON.stringify(expected)}、実際 ${JSON.stringify(got)}`);
  }
}
if (failures.length > 0) {
  console.error(`verify-racecard-rate-window: ${failures.length} 件\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`verify-racecard-rate-window: OK（${cases.length} 件）`);
