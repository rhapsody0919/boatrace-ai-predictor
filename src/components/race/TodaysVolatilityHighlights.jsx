/**
 * TodaysVolatilityHighlights - 本日のイン崩れ注意度ハイライト（ホーム画面の会場グリッド直前）
 *
 * BOA-822: イン崩れ注意度（get_today_races の inCaution、朝の生成が保存した pct・level）
 * で並べる。列は崩れやすい（高い順）と堅め（低い順）、値は割合と段の札（承認モック mock/2-lists-375.png）。
 */
import { Link } from "react-router-dom";
import TermHintButton from "./TermHintButton";
import { HOME_AI_TAB_TIE } from "../../pure/homeAiTabGuide.js";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { getRaceId } from "../../utils/raceId";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { getRaceStatus, RACE_STATUS } from "../../utils/raceStatus";
import { pickVolatilityHighlights } from "../../utils/volatilityHighlights";
import InCautionBadge from "./InCautionBadge";
import { trackEvent } from "../../utils/analytics";
import { useVisibleOnce } from "../../hooks/useVisibleOnce";
import {
  cautionClickEvent,
  cautionVisibleEvent,
} from "../../utils/cautionEvents";

/** ホームの注意度の欄から送る（BOA-822 task 27、measurement.md の home_highlight） */
const sendHomeCaution = (input) => {
  const ev = input.target
    ? cautionClickEvent({ surface: "home_highlight", ...input })
    : cautionVisibleEvent({ surface: "home_highlight" });
  if (ev) trackEvent(ev.name, ev.params);
};
import "./TodaysVolatilityHighlights.css";

// 注意度の欄はトップでは要約にし、全部は /today に任せる（導線の直し 2026-12-01、取りまとめの判断「注意度はトップ要約・/today 詳細」）
const IN_CAUTION_HOME_COUNT = 3;

/** 締切を過ぎたか（結果が出たレースも含む）。締切前のレースから選ぶために使う（BOA-757） */
const isClosed = (race, nowHHMM) =>
  getRaceStatus({ startTime: race.startTime, result: race.result }, nowHHMM) !==
  RACE_STATUS.UPCOMING;

/** BOA-822: イン崩れ注意度で並べるレース。値の無いレース（中止・1号艇の欠場など）は入れない */
function flattenInCautionRaces(venuesData, nowHHMM) {
  const races = [];
  for (const venue of venuesData || []) {
    for (const race of venue.races || []) {
      if (isRaceCancelled(race)) continue;
      const ic = race.inCaution;
      if (!ic || typeof ic.pct !== "number") continue;
      races.push({
        raceId: getRaceId({ rawData: race }),
        venueName: venue.placeName,
        venueCode: Number(venue.placeCd),
        raceNo: race.raceNo,
        startTime: race.startTime || null,
        pct: ic.pct,
        // 段は朝の生成が保存した値をそのまま使う（画面で閾値をかけ直さない、plan §1）
        level: ic.level,
        closed: isClosed(race, nowHHMM),
        rank1: race.result?.rank1 ?? null,
      });
    }
  }
  return races;
}

// 列が空でも見出しと「該当なし」を出す。列ごと消すと、崩れ注意のレースが無いのか読み込めていないのかが
// 分からず、1440px では残った列が全幅に伸びた（PR #1248 ファン評価2周目）
function HighlightList({
  title,
  races,
  emptyText,
  t,
  onRaceClick = null,
  countLabel = null,
}) {
  return (
    <div className="volatility-highlights__column">
      <h3 className="volatility-highlights__column-title">
        {title}
        {/* 何件のうちの上位か（母数を出す。取りまとめの判断 2026-12-02） */}
        {countLabel && races.length > 0 && (
          <span className="volatility-highlights__pool-count">
            {countLabel}
          </span>
        )}
      </h3>
      {races.length === 0 ? (
        <p className="volatility-highlights__empty">{emptyText}</p>
      ) : (
        <ul className="volatility-highlights__list">
          {races.map((race) => (
            <li key={race.raceId}>
              <RaceLink race={race} t={t} onRaceClick={onRaceClick} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RaceLink({ race, t, onRaceClick = null }) {
  const localize = useLocalizedPath();
  return (
    <Link
      // 注意度の行は AI予想タブ（注意度のカード）を開く（2026-10-18 オーナー決定）
      to={localize(`/race/${race.raceId}?tab=aiPrediction`)}
      className="volatility-highlights__race-link"
      onClick={onRaceClick ? () => onRaceClick(race) : undefined}
    >
      <div className="volatility-highlights__race-main">
        <span translate="no">
          {t(`venues.${race.venueCode}`, race.venueName)} {race.raceNo}R
          {race.startTime && (
            <span className="volatility-highlights__time">
              {" "}
              {race.startTime}
            </span>
          )}
          {race.closed && (
            <span className="volatility-highlights__closed">
              {t("home.volatilityHighlightsClosed")}
            </span>
          )}
        </span>
        <span className="volatility-highlights__percentile">
          {race.pct}% <InCautionBadge level={race.level} />
        </span>
      </div>
      {/* 展開予測（最有力の展開）は出さない。ほぼ全レースが「① 逃げ」で見分けに使えず、同じ会場内の
          相対値である崩れやすさと並ぶと、「イン崩れ注意（高）」の列で逃げが最有力と言っているように
          見えた（PR #1248 ファン評価1・2周目、ユーザー判断で外した）。展開は各レースの AI予想タブで見る */}
      {/* 締切済みのレースは結果も出す（振り返り）。「結果: 3号艇が1着」と結果だと分かる形にする。
          進入コースはホームのデータ（get_today_races）に無いので出さない */}
      {race.closed && (
        <div className="volatility-highlights__result">
          {race.rank1 != null
            ? t("home.volatilityHighlightsResult", { boat: race.rank1 })
            : t("home.volatilityHighlightsResultPending")}
        </div>
      )}
    </Link>
  );
}

/** BOA-822: 今日のイン崩れ注意度（崩れやすい順・堅めの順の2列。行全体を押せる） */
function TodaysVolatilityHighlights({ venuesData, nowHHMM = null }) {
  const { t, i18n } = useTranslation();
  const {
    high: highRaces,
    low: lowRaces,
    allClosed,
    poolSize,
    highTotal,
    lowTotal,
  } = pickVolatilityHighlights(
    flattenInCautionRaces(venuesData, nowHHMM),
    IN_CAUTION_HOME_COUNT,
    "pct",
  );
  // 欄が画面に入ったらページごとに1回（race_id・段なし）。行を押したらそのレースの段つき（BOA-822 task 27）
  const visibleRef = useVisibleOnce(
    poolSize > 0 ? "home_highlight" : null,
    () => sendHomeCaution({}),
  );
  const onRaceClick = (race) =>
    sendHomeCaution({
      target: "race",
      raceId: race.raceId,
      inCaution: { level: race.level },
    });
  if (poolSize === 0) return null;
  const emptyKey = allClosed ? "Closed" : "Open";
  return (
    <section
      className="volatility-highlights volatility-highlights--in-caution"
      ref={visibleRef}
    >
      <h2 className="volatility-highlights__title">
        {t("inCaution.home.title")}
      </h2>
      {/* 定義の1行は短く、勝率差の決め方・期間（2019年4月〜前日）・準優勝戦と優勝戦の扱いは「?」へ（V-26、plan.md §14、H5 オーナー承認 12/7） */}
      <p className="volatility-highlights__scale-note">
        {t("inCaution.listNoteShort")}
        <TermHintButton termKey="inCautionListNote" />
      </p>
      {i18n.resolvedLanguage === "ja" && (
        <p className="volatility-highlights__scale-note">{HOME_AI_TAB_TIE.inCaution}</p>
      )}
      {allClosed && (
        <p className="volatility-highlights__closed-note">
          {t("home.volatilityHighlightsClosedNote")}
        </p>
      )}
      <div className="volatility-highlights__columns">
        <HighlightList
          title={t("inCaution.home.highTitle")}
          races={highRaces}
          emptyText={t(`inCaution.home.highEmpty${emptyKey}`)}
          t={t}
          onRaceClick={onRaceClick}
          countLabel={t(`inCaution.home.poolCountHigh${emptyKey}`, {
            count: highTotal,
          })}
        />
        <HighlightList
          title={t("inCaution.home.lowTitle")}
          races={lowRaces}
          emptyText={t(`inCaution.home.lowEmpty${emptyKey}`)}
          t={t}
          onRaceClick={onRaceClick}
          countLabel={t(`inCaution.home.poolCountLow${emptyKey}`, {
            count: lowTotal,
          })}
        />
      </div>
      {/* i18n-allow-start: ja のときだけ出す導線（遷移先の /today が ja 専用） */}
      {i18n.language === "ja" && (
        <p className="volatility-highlights__today-link">
          {/* 行き先は /today の注意度の欄（中くらいは件数だけなので「崩れやすい・堅め」と書く。ファン評価 #4013） */}
          <Link to="/today#in-caution">崩れやすい・堅めの全レースを見る →</Link>
        </p>
      )}
      {/* i18n-allow-end */}
      <AccuracyLink
        label={t("inCaution.home.accuracyLink")}
        onClick={() => sendHomeCaution({ target: "accuracy" })}
      />
    </section>
  );
}

// BOA-248: イン崩れ指数を根拠にレースを選んだユーザーが、その指数自体の
// 実測精度をすぐ確認できるよう、ハイライト直後に導線を置く
function AccuracyLink({ label, onClick }) {
  const localize = useLocalizedPath();
  return (
    <p className="volatility-highlights__accuracy-link">
      <Link to={localize("/accuracy")} onClick={onClick}>
        {label}
      </Link>
    </p>
  );
}

export default TodaysVolatilityHighlights;
