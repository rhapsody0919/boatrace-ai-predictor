import RacerGradeBadge, { RookieYearTag } from "../racer/RacerGradeBadge";
import { useRookieYears } from "../../hooks/useRookieYears";
import RacerLabelBundle from "../racer/RacerLabelBundle";
import { racerLabelList } from "../../pure/racerLabels.js";
import FlyingBadge from "./FlyingBadge";

/**
 * 出走表の「級別・勝率」のセルの飾り: 選手の級の札（共通の RacerGradeBadge）と、F・L の印、新人の札（1年目・2年目）。
 * 行の定義（raceIndicatorsRowDefs の gradeBadge）へ使い手が渡す
 */
export default function RaceGradeAdornment({ grade, flyingRow, currentMeet = false, racerId = null, inya = false }) {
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
      {/* イン屋の札（F・L は上の FlyingBadge が出す。今節の区別があるので札の束には入れない）。新人は年目を出すこの札のまま */}
      <RacerLabelBundle labels={racerLabelList({ inya })} flat />
      <RookieYearTag year={rookieYear} />
    </>
  );
}
