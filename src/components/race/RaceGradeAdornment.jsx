import RacerGradeBadge, { RookieYearTag } from "../racer/RacerGradeBadge";
import FlyingBadge from "./FlyingBadge";

/**
 * 出走表の「級別・勝率」のセルの飾り: 選手の級の札（共通の RacerGradeBadge）と、F・L の印、新人の札（1年目・2年目）。
 * 行の定義（raceIndicatorsRowDefs の gradeBadge）へ使い手が渡す
 */
export default function RaceGradeAdornment({ grade, flyingRow, currentMeet = false, rookieYear = null }) {
  return (
    <>
      <RacerGradeBadge grade={grade} />
      <FlyingBadge
        count={flyingRow?.f_count}
        currentMeet={currentMeet}
        lateCount={flyingRow?.l_count}
      />
      <RookieYearTag year={rookieYear} />
    </>
  );
}
