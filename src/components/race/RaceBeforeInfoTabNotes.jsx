/**
 * RaceBeforeInfoTab の「展示情報」表の下の注記・出典。
 * RaceBeforeInfoTab.jsx から移しただけ（出力は変えない）。
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { movedBoatsOf } from "../../pure/exhibitionCourse.js";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "./TermHintButton.jsx";
import { originalExhibitionKindLabels, toNumber } from "./raceIndicators";
import { formatCapturedAtJst } from "../../utils/formatters";

// 出走表の体重の取得失敗は、展示前の体重を出せないときだけ示す
// （全艇に直前情報の体重があれば、表示に影響しないため）
function EntryWeightError({ entryWeights, sortedPlayers, analysis, onRetry }) {
  const { t } = useTranslation();
  const allHaveTodayWeight = sortedPlayers.every(
    (p) =>
      toNumber(
        (analysis.motorMaintenance ?? []).find(
          (r) => r.boat_number === p.number,
        )?.today_weight,
      ) !== null,
  );
  if (entryWeights.state !== "error" || allHaveTodayWeight) return null;
  return (
    <InlineFetchError
      message={t("beforeInfo.entryWeightFetchError")}
      onRetry={onRetry}
    />
  );
}

function OriginalExhibitionSource({ originalExhibition }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="rbi-source-text">
        {t("beforeInfo.originalExhibitionSource", {
          items: originalExhibitionKindLabels(t, originalExhibition.kinds).join(
            t("beforeInfo.originalExhibitionItemSeparator"),
          ),
        })}
      </p>
      {formatCapturedAtJst(originalExhibition.capturedAt) && (
        <p className="rbi-source-text">
          {t("beforeInfo.originalExhibitionCapturedAt", {
            time: formatCapturedAtJst(originalExhibition.capturedAt),
          })}
          {t("home.jstNote")}
        </p>
      )}
    </>
  );
}

// オリジナル展示（BOA-452 / ADR-0067）の出典。値を出したときだけ、
// 表のすぐ下に1回。ピットレポート（RacePitReportSection）と同じ形で、
// 出典・取得時刻・再配布しない旨の3点を書く
function SourceBlock({
  hasOriginalExhibitionSource,
  hasExhibitionCourseSource,
  exhibitionCourseTime,
  originalExhibition,
}) {
  const { t } = useTranslation();
  return (
    <div className="rbi-source" data-testid="rbi-source">
      {hasExhibitionCourseSource && (
        <p className="rbi-source-text">
          {t("beforeInfo.exhibitionCourseSource")}
          {exhibitionCourseTime && (
            <>
              {" / "}
              {t("beforeInfo.originalExhibitionCapturedAt", {
                time: exhibitionCourseTime,
              })}
              {t("home.jstNote")}
            </>
          )}
        </p>
      )}
      {hasOriginalExhibitionSource && (
        <OriginalExhibitionSource originalExhibition={originalExhibition} />
      )}
      {/* 注記は1回だけ。BOATCASTだけなら従来の文言、展示進入を含むなら
          出典が2つありうるので「各出典で」の文言にする */}
      <p className="rbi-source-text">
        {hasExhibitionCourseSource
          ? t("beforeInfo.rawValuesNote")
          : t("beforeInfo.originalExhibitionNote")}
      </p>
    </div>
  );
}

/**
 * 展示情報の表の見出し。集計期間（表の下の 💡 の注）と金の枠・⚠の凡例を、見出しの「?」でも読めるようにする
 * （plan.md §14。オーナー 2026-12-15「直前情報タブで、文字が多い」）。文は変えない。表の下の段落は、それを読む既存の
 * 試験を「?」から読む形に直した後の PR で外す（1つの PR の5ファイルの線に収めるため3本に分けた）
 */
export function DetailTableHeading({ noMeetComparison }) {
  const { t } = useTranslation();
  return (
    <h3 className="rbi-heading">
      {t("beforeInfo.detailTableTitle")}
      <TermHintButton
        termKey="beforeInfoDetailTable"
        period={t("beforeInfo.detailTableNote")}
        explanation={t(noMeetComparison ? "beforeInfo.bestLegendNoMeet" : "beforeInfo.bestLegend")}
      />
    </h3>
  );
}

export default function RaceBeforeInfoTabNotes({
  entryWeights,
  sortedPlayers,
  analysis,
  onRetryEntryWeights,
  showPreExhibitionNote,
  showTurnTimeNote,
  exhibitionCourseOutOfRange,
  hasOriginalExhibitionSource,
  hasExhibitionCourseSource,
  exhibitionCourseTime,
  originalExhibition,
}) {
  const { t } = useTranslation();
  return (
    <>
      <EntryWeightError
        entryWeights={entryWeights}
        sortedPlayers={sortedPlayers}
        analysis={analysis}
        onRetry={onRetryEntryWeights}
      />
      {showPreExhibitionNote && (
        <p className="rbi-note" data-testid="rbi-pre-exhibition-note">
          {t("beforeInfo.preExhibitionNote")}
        </p>
      )}
      {/* 「※」の行に近いよう、表の下の注記の先頭に置く（ファン評価1周目） */}
      {showTurnTimeNote && (
        <p className="rbi-note" data-testid="rbi-turn-time-venue-note">
          ※ {t("beforeInfo.turnTimeVenueNote")}
        </p>
      )}
      {/* 金の枠の意味は1行だけ表の下に残す（入口が見出しの「?」だけだと、金の無い行を付け忘れと読む。ファン評価 2026-12-15） */}
      <p className="rbi-note" data-testid="rbi-best-legend-line">{t("beforeInfo.bestLegendLine")}</p>
      {/* 展示進入が枠なりでないとき（前付けなど）、見方の記事へつなぐ（ご意見 2026-12-15）。記事の節は見出しの名で案内する */}
      {movedBoatsOf(analysis.motorMaintenance).length > 0 && (
        <p className="rbi-note" data-testid="rbi-entry-moved-note">
          {t("beforeInfo.entryMovedNote")}
          <Link to="/blog/course-prediction-tips">{t("beforeInfo.entryMovedLink")}</Link>
        </p>
      )}
      {exhibitionCourseOutOfRange && (
        <p className="rbi-note" data-testid="exhibition-course-out-of-range">
          {t("beforeInfo.exhibitionCourseOutOfRange")}
        </p>
      )}
      {(hasOriginalExhibitionSource || hasExhibitionCourseSource) && (
        <SourceBlock
          hasOriginalExhibitionSource={hasOriginalExhibitionSource}
          hasExhibitionCourseSource={hasExhibitionCourseSource}
          exhibitionCourseTime={exhibitionCourseTime}
          originalExhibition={originalExhibition}
        />
      )}
    </>
  );
}
