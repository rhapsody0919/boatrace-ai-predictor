/**
 * UpcomingDeadlineRaces - トップの「まもなく締切のレース」の節（PV09 T1・案 B、BOA-1690）
 *
 * 置き場所は TodayVenuesSection の UpdateStatus の下・初めての人の案内のカード（FirstVisitGuideCard）と
 * IntroBanner より上。最初の画面にレースの中身を出し、1回でレースへ入れるようにする。
 * - PC（768px 以上）は最大6行を3列×2段。スマホは3行＋「もっと見る」。押すと残りを出し、ボタンは消す（閉じない）
 * - 時刻は「締切予定 HH:MM」の固定の字だけ。「あと○分」・展開の1語は出さない（オーナー決定）
 * - 的中率・回収率・買い目・展開予測の語と数字は出さない（docs/decisions/site-positioning.md）
 * - ボット向けのトップ（botPageModel.js の buildTopModel）も同じ純関数で同じ行を同じ並びに出す
 * - 読み込み中は同じ高さの場所を取る（CLS を出さない）。残りが0なら節ごと出さない
 * - 行は 4行目以降も DOM に置き、スマホでは CSS で隠す（PC の幅では常に見える）
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getRaceStageBadge } from "../constants/raceStageConfig";
import {
  raceNumberLabel,
  deadlineValueText,
  pickUpcomingDeadlineRaces,
} from "../utils/raceListDisplay";
import {
  moreButtonVenues,
  UPCOMING_MOBILE_VISIBLE,
} from "../pure/upcomingDeadlineRaces";
import { getTodayJST } from "../utils/dateUtils";
import InCautionBadge from "./race/InCautionBadge";
import OuterAlertBadges from "./race/OuterAlertBadges";
import { useOuterAlertBoats } from "../hooks/useOuterAlertBoats";
import { useRaceLink } from "../hooks/useRaceLink";
import "./UpcomingDeadlineRaces.css";

const FINAL_BADGE = getRaceStageBadge("優勝戦");

function moreLabel(t, rows) {
  const { venues, hasOthers } = moreButtonVenues(rows);
  const names = venues
    .map(
      (v) =>
        `${t(`venues.${v.venueCode}`)}${v.isFinal ? ` ${t(FINAL_BADGE.i18nKey)}` : ""}`,
    )
    .join(t("home.upcomingDeadline.venueSeparator"));
  return t(
    hasOthers
      ? "home.upcomingDeadline.moreWithOthers"
      : "home.upcomingDeadline.more",
    { venues: names },
  );
}

function RaceRow({ row, hidden }) {
  const { t } = useTranslation();
  // 行き先はレース詳細（/my の中ではマイボードのレースボード。useRaceLink）
  const link = useRaceLink()(row.raceId);
  // 5号艇・6号艇アラートの札（「崩れやすい」の隣、オーナー 12/20）。日ごとに1回の取得を全行で共有する
  const alertBoats = useOuterAlertBoats(row.raceId);
  return (
    <li
      className={`upcoming-deadline__item${hidden ? " upcoming-deadline__item--more" : ""}`}
    >
      <Link
        to={link.to}
        state={link.state}
        className="upcoming-deadline__link"
      >
        <span className="upcoming-deadline__top">
          <span className="upcoming-deadline__race-group">
            <span className="upcoming-deadline__race" translate="no">
              {t(`venues.${row.venueCode}`)} {raceNumberLabel(row.raceNo)}
            </span>
            {/* 札は会場・R の隣（下の段は選手名が札に押し潰された。ファン評価）。2枚は1枚にまとめる */}
            <OuterAlertBadges boats={alertBoats} merge />
          </span>
          <span className="upcoming-deadline__time">
            <span className="upcoming-deadline__time-label">
              {t("home.upcomingDeadline.deadline")}
            </span>{" "}
            <span className="upcoming-deadline__time-value">
              {deadlineValueText(t, row.startTime)}
            </span>
          </span>
        </span>
        <span className="upcoming-deadline__bottom">
          {row.gradeLabel && (
            <span
              className="upcoming-deadline__badge"
              style={{ background: row.gradeColor }}
            >
              {row.gradeLabel}
            </span>
          )}
          {row.isFinal && (
            <span
              className="upcoming-deadline__badge"
              style={{ background: FINAL_BADGE.color }}
            >
              {FINAL_BADGE.emoji} {t(FINAL_BADGE.i18nKey)}
            </span>
          )}
          {row.boat1 && (
            <span className="upcoming-deadline__racer" translate="no">
              <span className="upcoming-deadline__boat" aria-hidden="true">
                1
              </span>
              <span className="upcoming-deadline__racer-name">
                {row.boat1.name}
              </span>
              {row.boat1.rank && (
                <span className="upcoming-deadline__racer-rank">
                  {row.boat1.rank}
                </span>
              )}
            </span>
          )}
          {row.cautionHigh && <InCautionBadge level="high" />}
        </span>
      </Link>
    </li>
  );
}

// この時刻より後は締切前のレースが残らない（ミッドナイトの最終の締切は 22:45、録画 2026-12-05 等で確かめた）。
// 読み込み中に高さを取っても、着いた後に節ごと消えて下のカードが約300px 上へ詰まった（GSC のモバイルの CLS 不良、
// 2026-12-09 の 23時台に本番の 375px で 0.15）ので、この後は取らない。ミッドナイトの無い日の 20:45〜22:50 は残る
const NO_UPCOMING_AFTER = "22:50";

export default function UpcomingDeadlineRaces({ venuesData, nowHHMM, loading }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (loading && nowHHMM >= NO_UPCOMING_AFTER) return null;
  if (loading) {
    return (
      <div
        className="upcoming-deadline upcoming-deadline--placeholder"
        aria-hidden="true"
      />
    );
  }
  const rows = pickUpcomingDeadlineRaces(venuesData, nowHHMM, { today: getTodayJST() });
  if (rows.length === 0) return null;
  const hasMore = rows.length > UPCOMING_MOBILE_VISIBLE;
  return (
    <section
      className={`upcoming-deadline${expanded ? " upcoming-deadline--expanded" : ""}`}
      aria-labelledby="upcoming-deadline-title"
    >
      <h3 id="upcoming-deadline-title" className="upcoming-deadline__title">
        ⏱️ {t("home.upcomingDeadline.title")}
      </h3>
      <ul className="upcoming-deadline__list">
        {rows.map((row, i) => (
          <RaceRow
            key={row.raceId}
            row={row}
            hidden={i >= UPCOMING_MOBILE_VISIBLE}
          />
        ))}
      </ul>
      {hasMore && !expanded && (
        <button
          type="button"
          className="upcoming-deadline__more"
          onClick={() => setExpanded(true)}
        >
          {moreLabel(t, rows)}
        </button>
      )}
    </section>
  );
}
