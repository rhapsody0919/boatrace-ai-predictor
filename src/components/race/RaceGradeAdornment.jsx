import RacerGradeBadge, { RookieYearTag } from "../racer/RacerGradeBadge";
import { useRookieYears } from "../../hooks/useRookieYears";
import FlyingBadge from "./FlyingBadge";

/**
 * 出走表の「級別・勝率」のセルの飾り: 選手の級の札（共通の RacerGradeBadge）と、F・L の印、新人の札（1年目・2年目）。
 * 行の定義（raceIndicatorsRowDefs の gradeBadge）へ使い手が渡す
 */
export default function RaceGradeAdornment({ grade, flyingRow, currentMeet = false, racerId = null }) {
  // 新人の札（公式の登録期から1年目・2年目。選手ページの札と同じ判定）。全選手の一覧は24時間キャッシュなので、6艇ぶん呼んでも取得は1回
  const rookieYear = useRookieYears([racerId]).get(String(racerId))?.year ?? null;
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
