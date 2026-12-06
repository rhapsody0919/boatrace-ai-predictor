/**
 * VenueWindToday - 会場ページの風の表（#wind）の上に置く「今日の風」の2行と、その区分の数字の1文（見本 v3、オーナー 2026-12-06「方位つきで作って」）
 *
 * 今日の風は「この日の水面傾向」と同じ直前情報の最後の観測（取得は VenueWindSection の useTodayCondition。表の今日の行の印と同じ値を使う）。
 * 直前情報の前・開催の無い日・区分が分からない日は何も出さない。取得の失敗は InlineFetchError（「データなし」にしない）
 */
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import { venueWindToday, windTodayLeadKind } from "../../pure/venueWindToday.js";

/** 札「今日」（表の今日の行にも同じ物を付ける） */
export function TodayTag() {
  const { t } = useTranslation();
  return <span className="venue-wind-today-tag">{t("venueCharacteristics.windToday.tag")}</span>;
}

function Lead({ today, venue, view, period }) {
  const { t } = useTranslation();
  const { row, sector } = today;
  const kind = windTodayLeadKind(row);
  const bin = t(`weatherInEscape.bins.${sector}`);
  // 弱い・横風は表の行と同じ「強さを問わず横風か1m以下」（「1m以下・横風」だと強い横風が入らないと読める。ファン評価 P2）
  const sub = t(sector === "calm_cross" ? "venueDayWater.calmSub" : `weatherInEscape.binSubs.${sector}`);
  const values = {
    bin,
    sub,
    venue,
    n: row.n.toLocaleString(),
    rate: row.rate?.toFixed(1),
    venueRate: view.venueRate.toFixed(1),
    period,
    ref: row.reference ? t("venueCharacteristics.windToday.refSuffix") : "",
  };
  return (
    <p className="venue-wind-today__lead" data-testid="venue-wind-today-lead" data-lead={kind}>
      {t(`venueCharacteristics.windToday.lead.${kind}`, values)}
    </p>
  );
}

export default function VenueWindToday({ condition, view, venueCode, venue, period }) {
  const { t } = useTranslation();
  if (condition.failed) return <InlineFetchError onRetry={condition.retry} />;
  const today = venueWindToday(condition.latest, view, venueCode);
  if (!today) return null;
  const { kind, speed, compass, sector, raceNumber, isLastRace } = today;
  // 区分の名の途中で折らない（「向かい風・／強」と折れると別の区分に読める。ファン評価 P3）。文字の間に WORD JOINER
  const binName = [...t(`weatherInEscape.bins.${sector}`)].join("\u2060");
  const showSpeed = speed != null && kind !== "calm";
  return (
    <div className="venue-wind-today" data-testid="venue-wind-today" data-sector={sector}>
      <p className="venue-wind-today__now">
        <TodayTag />
        {kind && t(`venueDayWater.kind.${kind}`)}
        {showSpeed && ` ${speed}m`}
        {compass && (
          <span className="venue-wind-today__soft">
            {t("venueCharacteristics.windToday.compass", { compass: t(`beforeInfo.windDirection.${compass}`) })}
          </span>
        )}
        {t("venueCharacteristics.windToday.bin", { bin: binName })}
        <span className="venue-wind-today__at">{t("venueCharacteristics.windToday.at", { race: raceNumber })}</span>
      </p>
      <p className="venue-wind-note venue-wind-today__note">
        {/* 横風と1m以下の向かい風・追い風は、区分が「弱い・横風」になる理由を先に言う（ファン評価 P2） */}
        {sector === "calm_cross" && t("venueCharacteristics.windToday.crossNote")}
        {/* 最終レースの値なら「次のレースまで」と言わない（ファン評価 P3） */}
        {t(isLastRace ? "venueCharacteristics.windToday.noteLast" : "venueCharacteristics.windToday.note")}
      </p>
      <Lead today={today} venue={venue} view={view} period={period} />
    </div>
  );
}
