/**
 * 出走表の全国勝率・当地勝率の 0.00 を「走っていない」として値なし（画面は「—」）にすること（登録簿 racer.winRate.official・racer.localWinRate.official、部品化 T-29、オーナー 2026-12-07）
 *
 * 勝率は6着でも点が付くので、F・L・失格だけの選手を除けば、走れば 0 にならない（出走表に出走数が無いので、その選手も値なしになる）。分析ツールの出走表（RaceCardDataTable の rateOrNone）は「—」、
 * データ出走表は「0.00」と出し、同じ値の出し方が画面で違った。全国2連率の 0.0% は「走って2着以内が無い」なので変えない。
 * DB・通信なし。実行: node scripts/maintenance/verify-win-rate-zero-is-none.js
 */
import { RACER_POWER_INDICATORS } from "../../src/pure/indicatorRacerPower.js";

let failures = 0;
function check(label, pass, detail = "") {
  if (pass) console.log(`✅ ${label}`);
  else {
    failures++;
    console.error(`❌ ${label}${detail ? ` (${detail})` : ""}`);
  }
}

const def = (id) => RACER_POWER_INDICATORS.find((d) => d.id === id);
const players = [
  { number: 1, winRate: "6.53", localWinRate: "7.10", global2Rate: "45.0" },
  { number: 2, winRate: "0.00", localWinRate: "0.00", global2Rate: "0.0" },
  { number: 3, winRate: "4.40", localWinRate: "0", global2Rate: "30.5" },
  { number: 4, winRate: null, localWinRate: "", global2Rate: null },
];
const values = (id) => def(id).select({ players });

{
  const v = values("racer.winRate.official");
  check(
    "全国勝率: 0.00 は値なし、ほかは数のまま",
    v.get(2).value === null &&
      v.get(1).value === 6.53 &&
      v.get(3).value === 4.4 &&
      v.get(4).value === null,
    JSON.stringify([...v]),
  );
}
{
  const v = values("racer.localWinRate.official");
  check(
    "当地勝率: 0.00・0 は値なし、ほかは数のまま",
    v.get(2).value === null &&
      v.get(3).value === null &&
      v.get(1).value === 7.1 &&
      v.get(4).value === null,
    JSON.stringify([...v]),
  );
}
{
  const v = values("racer.twoRate.official");
  check(
    "全国2連率の 0.0 は 0 のまま（2着以内が無かった走）",
    v.get(2).value === 0,
    JSON.stringify([...v]),
  );
}

if (failures > 0) {
  console.error(`\n${failures}件の検証が失敗しました`);
  process.exit(1);
}
console.log("\nALL OK");
