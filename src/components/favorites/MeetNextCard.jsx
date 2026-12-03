/**
 * 初回の訪問者に次に来る理由を渡す案内「今節の続き」（docs/design/return-reason/、2026-12-03 オーナー承認）。
 * レース詳細の出走表の直下に、新規の端末だけに1枚。会場の☆と今節タブへの案内。
 * 出す条件は on・off で同じ純関数（src/pure/returnReason.js の returnCardBlocker）。満たした端末は乱数で半々に分け、
 * off の組には何も描かず、効きの記録（return_effect_start）だけ送る。一度出したらこの表示の間は残す（☆を押すと☆0件の条件が外れるため）
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFavorites } from "../../hooks/useFavorites.js";
import { getSeriesOfDate } from "../../services/scheduleQueries.js";
import { getDaysAgoJST } from "../../pure/jstDate.js";
import {
  FIRST_DAY_KEY, RETURN_CARD_KEY, finalDayInfo, newReturnCard, parseReturnCard, returnCardBlocker,
} from "../../pure/returnReason.js";
import { trackEvent, trackReturnEffect } from "../../utils/analytics.js";
import { localizePath } from "../../config/languages.js";
import { venueNameOf } from "../../utils/raceListDisplay.js";
import "./MeetNextCard.css";

const CELL = { rc_cell: "meet" };

// 保存を読む。読めない環境（プライベートの窓など）は null（毎回出るのを避けて出さない）
function readStore() {
  try {
    return {
      firstDay: localStorage.getItem(FIRST_DAY_KEY),
      card: parseReturnCard(localStorage.getItem(RETURN_CARD_KEY)),
    };
  } catch {
    return null;
  }
}

function saveCard(card) {
  try {
    localStorage.setItem(RETURN_CARD_KEY, JSON.stringify(card));
    return true;
  } catch {
    return false;
  }
}

// 出す条件を満たした端末に組を決めて保存し、効きの記録と表示の記録を送る。組（arm）を返す。保存できなければ null
function enroll(store) {
  const card = store.card ?? newReturnCard(Math.random());
  if (!saveCard(card)) return null;
  trackReturnEffect("start", { arm: card.arm });
  if (card.arm === "on" && !card.viewed) {
    trackEvent("return_card_view", CELL);
    saveCard({ ...card, viewed: true });
  }
  return card.arm;
}

export default function MeetNextCard({ venueCode, raceId, race, onOpenMeetTab }) {
  const favorites = useFavorites();
  const today = getDaysAgoJST(0);
  const raceDate = String(raceId ?? "").slice(0, 10);
  const [store] = useState(readStore);
  const [shown, setShown] = useState(null);
  const favoriteCount = favorites.racers.length + favorites.venues.length;
  const maybe = Boolean(store) && store.firstDay === today && raceDate === today && favoriteCount === 0;

  // 節の終わりの日（race_series.end_date）を引いてから出す条件を決める。取れなければ出さない。
  // 案内は本筋の情報でなく、出なくても失うものが無いので、失敗の帯は出さない（出す条件の「取れないときは出さない」）
  useEffect(() => {
    if (!maybe || !venueCode || shown) return undefined;
    let live = true;
    getSeriesOfDate(Number(venueCode), today).then(
      (meet) => {
        const end = meet?.end_date ?? null;
        const blocker = returnCardBlocker({
          firstDay: store.firstDay, today, raceDate, favoriteCount, seriesStart: meet?.start_date ?? null, seriesEnd: end,
          seriesDay: race?.seriesDay ?? null, isFinalDay: race?.isFinalDay ?? null, dismissed: Boolean(store.card?.dismissed),
        });
        if (!live || blocker !== null) return;
        const arm = enroll(store);
        if (arm) setShown({ arm, end, dismissed: false });
      },
      (error) => console.error("今節の続き: 節の日程を読めなかった", error),
    );
    return () => {
      live = false;
    };
  }, [maybe, venueCode, today, raceDate, favoriteCount, store, shown, race?.seriesDay, race?.isFinalDay]);

  if (!shown || shown.arm !== "on" || shown.dismissed) return null;
  return (
    <CardBody
      venueCode={venueCode}
      today={today}
      end={shown.end}
      favorites={favorites}
      onOpenMeetTab={onOpenMeetTab}
      onDismissed={() => setShown({ ...shown, dismissed: true })}
    />
  );
}

// 出すと決まった後の1枚（☆・今節タブ・閉じる）
function CardBody({ venueCode, today, end, favorites, onOpenMeetTab, onDismissed }) {
  const { t, i18n } = useTranslation();
  const [saveFailed, setSaveFailed] = useState(false);
  const venue = venueNameOf(t, venueCode);
  const { daysLeft, month, day } = finalDayInfo(today, end);
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" })
    .format(new Date(`${end}T00:00:00Z`));
  const date = t("returnCard.date", { month, day, weekday });
  const added = favorites.isVenueFavorite(Number(venueCode));
  // 文の間の空白は ja・zh-TW には入れない（訳の値に空白を持たせない。wording-editor 2026-12-03）
  const gap = /^(ja|zh)/.test(i18n.language) ? "" : " ";
  const act = (action) => trackEvent("return_card_action", { ...CELL, rc_action: action });

  const toggle = () => {
    const result = favorites.toggleVenue(Number(venueCode));
    setSaveFailed(result === "save_failed");
    if (result !== "added" && result !== "removed") return;
    trackEvent(result === "added" ? "favorite_add" : "favorite_remove", {
      fav_type: "venue", fav_entry: "return_card", fav_count: favorites.venues.length + (result === "added" ? 1 : -1),
    });
  };
  const dismiss = () => {
    act("dismiss");
    const card = readStore()?.card;
    if (card) saveCard({ ...card, dismissed: true });
    onDismissed();
  };

  return (
    <section className="meet-next-card" aria-label={t("returnCard.label")}>
      <p className="meet-next-card__lead">
        {t("returnCard.lead", { venue })}{" "}
        <em>{daysLeft === 1 ? t("returnCard.untilTomorrow", { date }) : t("returnCard.until", { date, days: daysLeft })}</em>
      </p>
      {!added && <p className="meet-next-card__note">{t("returnCard.note", { venue })}</p>}
      <div className="meet-next-card__actions">
        <button type="button" className="meet-next-card__star" aria-pressed={added} onClick={toggle}>
          <span className="meet-next-card__icon" aria-hidden="true">{added ? "★" : "☆"}</span>
          {added ? t("favorites.star.added") : t("returnCard.add", { venue })}
        </button>
        <button type="button" className="meet-next-card__link" onClick={() => { act("meet_tab"); onOpenMeetTab(); }}>
          {t("returnCard.meetLink")}
        </button>
      </div>
      {saveFailed && <p className="meet-next-card__error" role="alert">{t("favorites.toast.saveFailed")}</p>}
      {added && (
        <p className="meet-next-card__done" role="status">
          <b>★ {t("returnCard.done")}</b>{gap}{t("returnCard.doneRest")}{gap}
          <Link to={localizePath("/", i18n.language)} onClick={() => act("top_link")}>{t("returnCard.toTop")}</Link>
        </p>
      )}
      <button type="button" className="meet-next-card__close" aria-label={t("returnCard.close")} onClick={dismiss}>×</button>
    </section>
  );
}
