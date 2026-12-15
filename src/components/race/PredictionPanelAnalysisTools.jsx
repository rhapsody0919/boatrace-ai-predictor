/**
 * PredictionPanel の分析ツール群（データ出走表）。枠番別傾向は会場タブへ移した（オーナー 2026-12-15）
 *
 * 以前は下に分析ツールの畳み6つ（選手調子・STのズレ・展示タイム推移・選手別決まり手・
 * 回収率・超展開）を並べていた。出走表の行と重なるか定義・期間が画面に無いため、
 * 既定の画面から外した（オーナー 2026-11-24）。図は /winning-technique に残り、
 * 出走表の行の名前から飛べる
 */
import { Trans } from "react-i18next";
import DataRaceTable from "./DataRaceTable";
import MeetNextCard from "../favorites/MeetNextCard";
import AdSlot from "../AdSlot";
import { useMinWidth } from "../../hooks/useMinWidth";
import "./PredictionPanelAnalysisTools.css";

export default function PredictionPanelAnalysisTools({
  analysisRaceId,
  prediction,
  venueCode,
  race,
  onOpenMeetTab,
  onOpenVenueTab,
}) {
  // 1800px 以上は右の列の広告（raceSide）が貼り付いて残るので、中央の列の途中には置かない（1画面に2つ入れない）
  const hasSideAd = useMinWidth(1800);
  // 結果の出たレースは途中の広告を RaceDetailView の細いバナー（raceMid）に任せ、1ページの途中の広告を1つに保つ
  const showMidAd = !hasSideAd && !prediction?.result?.finished;
  return (
    <>
      {/* データ出走表（主役）: 出走6選手×客観的な生データの一覧マトリクス */}
      <DataRaceTable
        raceId={analysisRaceId}
        prediction={prediction}
        venueCode={venueCode}
      />

      {/* 初回の訪問者への案内「今節の続き」（docs/design/return-reason/）。出走表の直下 */}
      <MeetNextCard venueCode={venueCode} raceId={analysisRaceId} race={race} onOpenMeetTab={onOpenMeetTab} />

      {/* 出走前の途中の広告は、出走表を読み終えた後の区切りに 300×250 を1つ（オーナー 2026-12-09） */}
      {showMidAd && <AdSlot placement="raceMidRect" />}

      {/* この会場の枠番別傾向は会場タブへ移した（オーナー 2026-12-15）。いつもここで見ていた人への1行（ファン評価・visual-designer） */}
      <p className="race-venue-moved" data-testid="race-venue-moved">
        <Trans
          i18nKey="venueTendency.movedToVenueTab"
          components={{
            btn: <button type="button" className="race-venue-moved__btn" onClick={onOpenVenueTab} />,
          }}
        />
      </p>
    </>
  );
}
