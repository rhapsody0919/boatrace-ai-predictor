/**
 * モーターの推移の節の点の吹き出し（オーナー 2026-11-25 承認のモック、mock-motor-trend/tip/tip-mock.png）。
 * 選手の推移の吹き出し（TrendTooltip）と同じ形・同じ見た目（trc-tip）で、頭に「節へ →」でその節のページへ飛べる。
 * 3行: 節の期間・会場・グレード・日数／乗った選手（そのレース時点の級）とこの節の着順／点の値（節の初日の公式の率と、それまでの走数）。
 * 点の値はその節に入る前までの累計で、選手と着順はその節の中の物（3行目の「節の初日」「それまで」で示す）
 */
import { Link, useInRouterContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { localizePath } from "../../pure/localizePath.js";
import { GRADE_LABELS } from "../race/raceGradeLabels";
import { venueNameOf } from "../../utils/raceListDisplay";
import { finishMarkKeyOf } from "../../utils/prevResult";

const md = (date) => `${Number(date.slice(5, 7))}/${date.slice(8, 10)}`;

// 1走の着。公式の記号（F・欠 等）は訳した1字、着順は数字、どちらも無ければ「-」
function resultText(t, r) {
  if (typeof r === "number") return String(r);
  if (r == null) return "-";
  const key = finishMarkKeyOf(r);
  return key ? t(`dataTable.prevMark.${key}`) : r;
}

// 日ごとに空白で区切り、同じ日の走は続けて書く（ハイフンでつなぐと3連単の目に見える。ファン評価 11/25）
const orderText = (t, byDay) => byDay.map((d) => d.results.map((r) => resultText(t, r)).join("")).join(" ");

/**
 * @param {{tip: ReturnType<import("../../pure/motorGenerationTrend.js").motorMeetTip>, point: {value:number, runs:number},
 *   venueCode: number, metric: "top1Rate"|"top2Rate"|"top3Rate", leftPct: number, pinned: boolean, onClose: () => void}} props
 */
export default function MotorMeetTooltip({ tip, point, venueCode, metric, leftPct, pinned, onClose, latest = false }) {
  const { t, i18n } = useTranslation();
  const lp = (path) => localizePath(path, i18n.resolvedLanguage);
  return (
    <div className={`${latest ? "trc-tip-latest" : "trc-tip"}${pinned ? " is-pinned" : ""}${leftPct > 55 ? " is-flip" : ""}`} style={{ left: `${leftPct}%` }}>
      {pinned && (
        <button type="button" className="trc-tip-close" onClick={onClose} aria-label={t("basicInfo.trend.tipClose")}>
          ×
        </button>
      )}
      {/* 押す前から最新の節を出すので、Router の外（図だけを描く確かめ）では普通の a で描く */}
      {useInRouterContext() ? (
        <Link className="trc-tip-link" to={lp(`/venue/${Number(venueCode)}/meet/${tip.start}`)}>
          {t("analysis.motor.genTrend.toMeet")}
        </Link>
      ) : (
        <a className="trc-tip-link" href={lp(`/venue/${Number(venueCode)}/meet/${tip.start}`)}>
          {t("analysis.motor.genTrend.toMeet")}
        </a>
      )}
      <p className="trc-tip-line">
        {`${md(tip.start)}〜${md(tip.end)} ${venueNameOf(t, Number(venueCode))}`}
        {tip.grade && ` ${GRADE_LABELS[tip.grade] ?? tip.grade}`}
        {tip.days && ` ${t("analysis.motor.genTrend.tipDays", { n: tip.days })}`}
      </p>
      {/* 選手名と着順の並びは長くなりうるので、この行だけ折り返す（3行の決まりは見出しの数で守る） */}
      <p className="trc-tip-line mtc-tip-wrap">
        {tip.racerName && (
          <span translate="no">
            {t("analysis.motor.genTrend.tipRacer", {
              // 級はそのレース時点の値（A1〜B2）。モーターの率を読む前提の腕の目安（時系列の振り分け F-049）
              name: [tip.racerName.replace(/\s+/g, ""), tip.racerGrade].filter(Boolean).join(" "),
            })}{" "}
          </span>
        )}
        {t(tip.ongoing ? "analysis.motor.genTrend.tipFinishesSoFar" : "analysis.motor.genTrend.tipFinishes", {
          order: orderText(t, tip.byDay),
          n: tip.byDay.reduce((a, d) => a + d.results.length, 0),
        })}
      </p>
      {/* 走数が3桁になると狭い幅ではみ出すので、この行も折り返す（ファン評価 11/25） */}
      <p className="trc-tip-line trc-tip-value mtc-tip-wrap">
        {/* 1着率は当サイトが着順から出した値（公式に無い。オーナー 2026-12-01） */}
        {t(metric === "top1Rate" ? "analysis.motor.genTrend.tipValue1" : "analysis.motor.genTrend.tipValue", {
          metric: t(`analysis.motor.genTrend.metric.${metric}`),
          value: `${point.value.toFixed(1)}%`,
          runs: point.runs,
        })}
      </p>
    </div>
  );
}
