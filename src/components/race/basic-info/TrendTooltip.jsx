/**
 * 推移の線の点の吹き出し（オーナー 2026-11-25、ファン4人の検討の最終案。棚卸しの追補 timeseries-hover-links.md の「走」）。
 * 3行まで: 日付・会場・R・グレード／艇番→進入コース・着順・ST／その時点の値。頭に「レースへ →」でレース詳細へ飛べる。
 * 決まり手・展示は出さない（飛び先で見る）。ほかの艇の値は添えない（横の位置が艇ごとに違う日付になるため）。
 */
import { Link, useInRouterContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
// 言語の接頭辞は純関数の localizePath で付ける（config/languages は記事の束を読み込むので通さない）
import { localizePath } from "../../../pure/localizePath.js";
import {
  formatTrendValue,
  trendScaleOf,
} from "../../../pure/trendMetricScale.js";
import { GRADE_LABELS } from "../raceGradeLabels";
import { venueNameOf, raceNumberLabel } from "../../../utils/raceListDisplay";

// ST は公式の表記にそろえて先頭の 0 を省く（0.14 → .14）。F は記号を前に付ける（RecentRunsTableRows と同じ書き方）
const stText = (run) => {
  if (run.startTiming == null) return run.isFlying ? "F" : "-";
  const s = Number(run.startTiming).toFixed(2).replace(/^0/, "");
  return run.isFlying ? `F${s}` : s;
};

// 6艇の中の ST の順位（tipStRank の尺度。選手ページの ST の推移と、レース詳細の基本情報の直近10走）
const stRankText = (t, scale, run) =>
  scale.tipStRank && run.stRank != null
    ? ` ${t("basicInfo.trend.tipStRank", { rank: run.stRank })}`
    : "";

function finishText(t, run) {
  if (run.finishRank != null)
    return t("basicInfo.trend.tipRank", { rank: run.finishRank });
  if (run.absent) return t("basicInfo.finishAbsent");
  return run.finishMark ?? t("raceHistoryTable.finishUnknownShort");
}

// 押す前に出す最新の点は、押した点の吹き出し（trc-tip）と別の名にする（閉じたら trc-tip は消える）
const tipClass = (latest, pinned, leftPct) =>
  [
    latest ? "trc-tip-latest" : "trc-tip",
    pinned && "is-pinned",
    leftPct > 55 && "is-flip",
  ]
    .filter(Boolean)
    .join(" ");

// 日付（M/DD）。日付の無い走は出さない
const dayText = (run) =>
  run.date ? `${Number(run.date.slice(5, 7))}/${run.date.slice(8, 10)} ` : "";

// 「レースへ →」。押す前から最新の点を出すので、Router の外で描かれる所（図だけを描く確かめ）では普通の a で描く
function TipLink({ to, children }) {
  return useInRouterContext() ? (
    <Link className="trc-tip-link" to={to}>
      {children}
    </Link>
  ) : (
    <a className="trc-tip-link" href={to}>
      {children}
    </a>
  );
}

export default function TrendTooltip({
  point,
  metric,
  leftPct,
  pinned,
  onClose,
  scale = trendScaleOf(metric),
  latest = false,
}) {
  const { t, i18n } = useTranslation();
  const lp = (path) => localizePath(path, i18n.resolvedLanguage);
  const run = point.run;
  const showValue = scale.tipValue && point.value != null;
  return (
    <div
      className={tipClass(latest, pinned, leftPct)}
      style={{ left: `${leftPct}%` }}
    >
      {pinned && (
        <button
          type="button"
          className="trc-tip-close"
          onClick={onClose}
          aria-label={t("basicInfo.trend.tipClose")}
        >
          ×
        </button>
      )}
      {run && (
        <TipLink to={lp(`/race/${run.raceId}`)}>
          {t("basicInfo.trend.toRace")}
        </TipLink>
      )}
      {run && (
        <p className="trc-tip-line">
          {dayText(run)}
          {venueNameOf(t, Number(run.venueCode))} {raceNumberLabel(run.raceNo)}
          {run.raceGrade && ` ${GRADE_LABELS[run.raceGrade] ?? run.raceGrade}`}
        </p>
      )}
      {run && (
        <p className="trc-tip-line">
          {t("basicInfo.trend.tipCourse", {
            boat: run.boatNumber,
            course: run.entryCourse ?? "-",
          })}{" "}
          {finishText(t, run)}
          {scale.tipSt === false ? "" : ` ST ${stText(run)}`}
          {stRankText(t, scale, run)}
        </p>
      )}
      {showValue && (
        <p className="trc-tip-line trc-tip-value">
          {t(scale.tipValueKey ?? "basicInfo.trend.tipValue", {
            metric: t(`basicInfo.metrics.${metric}`),
            value: formatTrendValue(point.value, scale),
          })}
        </p>
      )}
    </div>
  );
}
