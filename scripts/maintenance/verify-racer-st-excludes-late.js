/**
 * 選手ページの絞り込みの平均ST（aggregateRacerVenueBoatStats）が、F に加えて出遅れ（着欄 L）の走も平均と ST の推移から外すこと（E-15、definition-unify Q3）
 *
 * 出走表の平均ST（v16 の st_mean30）と選手の平均ST（racerStStats）は F・L を外す。選手ページの絞り込みの平均だけ
 * F しか外していなかった。L の行に ST が入っていれば、遅いスタートが平均に混ざる。DB・通信なし。
 * 実行: node scripts/maintenance/verify-racer-st-excludes-late.js
 */
import { aggregateRacerVenueBoatStats } from "../../src/utils/racerVenueBoatStats.js";

let failures = 0;
function check(label, pass, detail = "") {
  if (pass) console.log(`✅ ${label}`);
  else {
    failures++;
    console.error(`❌ ${label}${detail ? ` (${detail})` : ""}`);
  }
}

const row = (raceId, st, { isFlying = false, finishMark = "1" } = {}) => ({
  raceId,
  venueCode: 12,
  raceGrade: "ippan",
  raceStage: null,
  boatNumber: 1,
  rank1: finishMark === "1" ? 1 : 2,
  rank2: finishMark === "1" ? 2 : 3,
  rank3: 3,
  rank4: 4,
  rank5: 5,
  rank6: 6,
  winningTechnique: finishMark === "1" ? "逃げ" : null,
  payoutWin: 0,
  payoutPlace1: 0,
  payoutPlace2: 0,
  exhibitionTime: null,
  startTiming: st,
  isFlying,
  finishMark,
  unranked: finishMark !== "1",
});

const history = [
  row("2026-11-01-12-01", 0.1),
  row("2026-11-02-12-01", 0.2),
  row("2026-11-03-12-01", 0.03, { isFlying: true, finishMark: "F" }),
  // ST が記録された出遅れ（本番に L の行で ST が入る場合）
  row("2026-11-04-12-01", 1.2, { finishMark: "L" }),
];
const s = aggregateRacerVenueBoatStats(history, null, null, null, null);
check(
  "平均ST は F と L を外した2走の平均 0.150",
  s.avgSt !== null && Math.abs(s.avgSt - 0.15) < 1e-9,
  `実際: ${s.avgSt}`,
);
const lPoint = s.series.find((p) => p.raceKey === "2026-11-04-12-01");
check(
  "L の走は ST の推移の点に値を持たない",
  !lPoint || lPoint.start_timing === null,
  JSON.stringify(lPoint),
);
const okPoint = s.series.find((p) => p.raceKey === "2026-11-02-12-01");
check(
  "ふつうの走は ST の推移に値が残る",
  okPoint?.start_timing === 0.2,
  JSON.stringify(okPoint),
);

if (failures > 0) {
  console.error(`\n${failures}件の検証が失敗しました`);
  process.exit(1);
}
console.log("\nALL OK");
