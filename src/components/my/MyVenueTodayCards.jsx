import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { useRowClickTracker } from "../../hooks/useRowClickTracker";
import { GRADE_CONFIG } from "../../constants/gradeConfig";
import { getVenueSeriesDayLabel } from "../../utils/seriesDayLabel.js";
import { formatMonthDay } from "../../utils/nextOpenDate";
import "./MyVenueTodayCards.css";

/** 締切までの時間（「あと6分」。60分以上は「あと3時間27分」と切り捨てずに出す） */
function useEta() {
  const { t } = useTranslation();
  return (minutes) => {
    if (minutes == null) return null;
    return minutes < 60
      ? t("myBoard.venueCard.eta", { n: minutes })
      : t("myBoard.venueCard.etaHours", { h: Math.floor(minutes / 60), m: minutes % 60 });
  };
}

function useStateText(nextOpenDates) {
  const { t } = useTranslation();
  const separator = "・";
  return (card) => {
    if (card.state === "open")
      return t("favorites.venues.open", { race: card.nextRaceNumber, time: `${card.nextStartTime}${t("home.jstNote")}` });
    if (card.state === "cancelled") return t("favorites.venues.cancelled");
    if (card.state === "finished") return t("favorites.venues.finished");
    const date = nextOpenDates?.get(card.venueCode);
    return date
      ? `${t("favorites.venues.closed")}${separator}${t("venueGrid.nextOpen", { date: formatMonthDay(date) })}`
      : t("favorites.venues.closed");
  };
}

function GradeMark({ grade }) {
  const { t } = useTranslation();
  const config = GRADE_CONFIG[grade];
  if (!config && grade !== "ippan") return null; // 未取得（unknown 等）は一般戦と断定しない
  return (
    <span className="my-venue-card__grade" style={config ? { backgroundColor: config.color } : undefined}>
      {config ? config.label : t("basicInfo.grades.ippan")}
    </span>
  );
}

/** ☆の会場ごとのカード。次の締切が早い順（開催なしは最後）は buildVenueTodayCards が決める。押すと会場ページ */
export default function MyVenueTodayCards({ cards, nextOpenDates }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const track = useRowClickTracker();
  const stateText = useStateText(nextOpenDates);
  const eta = useEta();
  const dayLabel = (races) => getVenueSeriesDayLabel(races, t); // トップの会場カードと同じ（初日・最終日はどれか1レースでも立てば）
  if (cards.length === 0) return null;
  return (
    <div className="my-venue-cards" data-testid="favorite-venues">
      {cards.map((card) => {
        const open = card.state === "open";
        const etaText = eta(card.minutesToNext);
        return (
          <Link key={card.venueCode} to={localize(`/venue/${card.venueCode}`)} className="favorite-runs__chip my-venue-card"
            data-state={card.state} onClick={() => track({ row_kind: "fav_venue", row_link: "venue_page", row_state: "none", fav_state: "runs" })}>
            <span className="my-venue-card__head">
              <span className="my-venue-card__name" translate="no">{t(`venues.${card.venueCode}`)}</span>
              {open && <GradeMark grade={card.grade} />}
              {open && card.seriesName && <span className="my-venue-card__series">{card.seriesName.normalize("NFKC")}</span>}
              {open && dayLabel(card.races) && <span className="my-venue-card__day">{dayLabel(card.races)}</span>}
            </span>
            <small className="my-venue-card__next">
              {stateText(card)}
              {open && etaText && <b className="my-venue-card__eta" data-soon={card.minutesToNext <= 30}>{etaText}</b>}
            </small>
            {card.inWin.total > 0 && card.state !== "closed" && (
              <span className="my-venue-card__in">{t("myBoard.venueCard.inWin", { n: card.inWin.total, wins: card.inWin.wins })}</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
