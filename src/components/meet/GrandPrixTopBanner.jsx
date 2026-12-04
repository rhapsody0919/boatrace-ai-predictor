import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { EDITION, PRIZE_RANKING } from "../../data/grandPrixFeature.js";
import { grandPrixPhase } from "../../pure/grandPrixPhase.js";
import { dayLabelOf, grandPrixBannerDayOf, grandPrixTodayLine, grandPrixVenueLine } from "../../pure/grandPrixToday.js";
import { isRaceCancelled } from "../../utils/raceCancellation.js";
import { getTodayJST } from "../../utils/dateUtils";
import "../race/SgNowBanner.css";

/**
 * トップの「グランプリ特集」の帯（BOA-1724）と、大村の会場ページの帯（開催中だけ、オーナー承認のモック 2026-12-04）。
 * 開幕前は開幕までの日数。開催中は何日目かを暦でなく番組（今日の大村のレースの seriesDay、grandPrixTodayOf）から取り、
 * 副題に今日のグランプリのレースを出す。番組がまだ無い間は日目を出さない（順延で暦とずれるため）。終わったら出さない。
 * 見た目は「SG開催中」の帯（SgNowBanner）と同じ。遷移先の /grandprix は ja 専用なので、ja のときだけ置く
 */
const WRAP = { display: "flex", flexDirection: "column", margin: "0 0 1rem" };
const PRIZE_NAMES = PRIZE_RANKING.racers.map((r) => r.name);
const todayOf = (venuesData) =>
  grandPrixBannerDayOf(venuesData, EDITION.venueCode, PRIZE_NAMES, isRaceCancelled, getTodayJST(), EDITION);

// i18n-allow-start: ja のときだけ出す導線（遷移先が ja専用ページ）
function Banner({ label, title, day, sub, cta }) {
  return (
    // 外枠は「SG開催中」の帯（.sg-now-banner）と別のクラスにする。既存の試験と SG の帯の数え方を変えないため
    <div className="gp-top-banner" role="region" aria-label={label} style={WRAP}>
      <Link to="/grandprix" className="sg-now-banner__link">
        <span className="sg-now-banner__grade" style={{ backgroundColor: "var(--color-grade-sg)" }}>
          SG
        </span>
        <span className="sg-now-banner__text">
          {title} {day && <span style={{ whiteSpace: "nowrap" }}>{day}</span>}
          {sub && <span className="gp-top-banner__sub" style={{ display: "block", fontWeight: 500, fontSize: "0.75rem" }}>{sub}</span>}
        </span>
        <span className="sg-now-banner__cta">{cta}</span>
      </Link>
    </div>
  );
}

/** @param {{venuesData?: object[]}} props - トップの今日のレース（getRaces().data）。無ければ日目と副題を出さない */
export default function GrandPrixTopBanner({ venuesData }) {
  const p = grandPrixPhase(getTodayJST(), EDITION);
  // 暦の上で終わった後も、順延で番組がまだグランプリなら出す（優勝戦が 12/21 以降にずれた日）
  const today = p.phase === "before" ? null : todayOf(venuesData);
  if (p.phase === "after" && !today) return null;
  if (p.phase === "before") {
    return <Banner label="グランプリ特集" title={`グランプリ特集（${EDITION.venueName}）`} day={`開幕まで${p.days}日`} cta="特集を見る →" />;
  }
  return (
    <Banner
      label="グランプリ特集"
      title={`グランプリ開催中（${EDITION.venueName}）`}
      day={today ? dayLabelOf(today.day) : null}
      sub={today ? grandPrixTodayLine(today) : null}
      cta="特集を見る →"
    />
  );
}

/** 大村の会場ページの帯。番組がグランプリの日（SG・開催の窓の中・seriesDay 1〜6）のときだけ出す */
export function GrandPrixVenueBanner({ venueCode, races }) {
  const { i18n } = useTranslation();
  if (i18n.language !== "ja" || Number(venueCode) !== EDITION.venueCode) return null;
  // 会場ページのレース（予想の形）はレース番号が raceNumber で raceNo が無い。今日のレースの形にそろえてから渡す
  // （そろえないとグランプリのレースが見つからず、中止の日にも「トライアル」と出た。ファン評価 2周目）
  const today = todayOf([{ placeCd: venueCode, races: races.map((r) => ({ ...r, raceNo: r.raceNo ?? r.raceNumber })) }]);
  if (!today) return null;
  return <Banner label="グランプリ特集" title="今日はグランプリ" day={dayLabelOf(today.day)} sub={grandPrixVenueLine(today)} cta="特集 →" />;
}
// i18n-allow-end
