import { useTranslation } from "react-i18next";
import TermHintButton from "../TermHintButton";
import InlineFetchError from "../../InlineFetchError";
import { ACCIDENT_BADGE_MIN_STARTS } from "../../../utils/accidentRate";

// 事故率の今期の日付（AccidentSummary と同じ書き方）。日付が無ければ出さない
const accidentPeriodText = (t, range) => {
  if (!range?.from) return undefined;
  return range.to
    ? t("basicInfo.accidentPeriod", range)
    : t("basicInfo.accidentPeriodOpen", { from: range.from });
};

// Fバッジ・Lバッジ・事故率の目印の凡例
export default function BasicInfoLegends({
  officialRates,
  accidentByRacer,
  accidentRangeLabel,
}) {
  const { t } = useTranslation();
  return (
    <>
      {/* Fバッジ・Lバッジの凡例。選手名の行は <button> で「?」を置けず、説明は
          title（ホバー）だけになるため、スマホでは意味を知る手段が無かった
          （BOA-440 ファン評価1周目）。バッジが1つも無いレースでは出さない。
          画面には何の凡例かの1行だけを置き、本数・色・「今節」・賞典除外の説明は「?」の中
          （plan.md §14、G1 束6③、オーナー承認 2026-12-01）。1行を丸ごと nowrap にすると en（約55字）が 375px で
          はみ出すので、折り返しは任せる */}
      {(officialRates ?? []).some(
        (r) => (r.f_count ?? 0) > 0 || (r.l_count ?? 0) > 0,
      ) && (
        <p className="rbit-note" data-testid="rbit-fl-legend">
          {t("basicInfo.flyingLegendLabel")}
          <TermHintButton termKey="flyingBadgeLegend" />
        </p>
      )}
      {/* 事故率の目印の凡例（BOA-327）。目印が1つでも出ているときだけ。「あと◯点」を予選の得点と
          取り違えないよう、何の点数かを書く（ファン評価1周目）。F・L の凡例と同じく、画面は1行と「?」、
          説明は「?」の中（plan.md §14、G1 束6③、オーナー承認 2026-12-01） */}
      {[...accidentByRacer.values()].some((a) => a.showBadge) && (
        <p className="rbit-note" data-testid="rbit-accident-legend">
          {t("basicInfo.accidentLegendLabel")}
          {/* 母数（出走N走以上だけに付ける）と今期の日付は「?」の中（plan.md §14 案B）。開いた欄の事故率の「?」と同じ期間 */}
          <TermHintButton
            termKey="accidentLegend"
            values={{ min: ACCIDENT_BADGE_MIN_STARTS }}
            period={accidentPeriodText(t, accidentRangeLabel)}
          />
        </p>
      )}
    </>
  );
}

// 棒の長さの決め方の注記（6艇の中の最小〜最大か、今日出走する選手の最小〜最大か）
export function BarScaleNotes({ scale, rates, shared }) {
  const { t } = useTranslation();
  return (
    <>
      {/* 公式の率と F・L の本数は1本の読み。欠けた物を言う（率を使わない表示でも F・L は欠ける） */}
      {rates.officialRatesFailed && (
        <InlineFetchError
          message={t(
            shared.needsOwnAggregation || shared.filters.metric === "avgSt"
              ? "basicInfo.flyingCountsError"
              : "basicInfo.officialRatesError",
          )}
          onRetry={rates.retryOfficialRates}
        />
      )}
      {/* 勝率（公式の点数）・平均STの棒は、6艇の中の最小〜最大で長さを決める。
          平均STは差が0.03秒でも棒の長さが10%と100%に開くので、長さだけで差の大きさを
          読ませないよう書き添える（#1064 ファン評価2周目）。画面には何と比べたかだけを短く、
          長さの開き方の説明は「?」の中（plan.md §14、勝率の真ん中の線の注記と同じ形） */}
      {scale.isRelativeScaleMetric && (
        <p className="rbit-metric-caveat rbit-relative-note">
          <span style={{ whiteSpace: "nowrap" }}>
            {t("basicInfo.relativeBarNote")}
            <TermHintButton termKey="basicInfoRelativeBar" />
          </span>
        </p>
      )}
      {/* 勝率（公式・全国）は今日出走する選手の最小〜最大と真ん中の線（意味づけ 2026-11-28）。
          画面には母数と比べる相手（真ん中の値）だけを短く、棒の長さの決め方は「?」の中（plan.md §14） */}
      {scale.day && (
        <p className="rbit-metric-caveat" data-testid="rbit-day-median-note">
          {t("basicInfo.dayMedianNote", { n: scale.day.n })}
          {/* 末尾の値と「?」を1かたまりにし、375px で「?」だけが次の行に落ちないようにする（visual-designer 11/29） */}
          <span style={{ whiteSpace: "nowrap" }}>
            {t("basicInfo.dayMedianValue", {
              median: scale.day.median.toFixed(2),
            })}
            <TermHintButton
              termKey="basicInfoDayMedian"
              values={{ n: scale.day.n, median: scale.day.median.toFixed(2) }}
            />
          </span>
        </p>
      )}
    </>
  );
}
