/**
 * 会場ページの節と日目の行と「1R〜12R」のボタン（公式の形、docs/design/venue-race-card-redesign/approved.md）。節の行は全グレード、
 * 値は先頭レース（会場カードと同じ）。日目は会場カード・レース詳細と同じ getVenueSeriesDayLabel。移り方は目印の近道と同じ
 */
import { useTranslation } from "react-i18next";
import { gradeConfigOf } from "../../utils/raceListDisplay";
import { getVenueSeriesDayLabel } from "../../utils/raceDetailHeading";
import "./VenueMeetHeading.css";

function monthDayText(date, lang) {
  return new Intl.DateTimeFormat(lang || "ja", {
    timeZone: "Asia/Tokyo",
    month: "long",
    day: "numeric",
  }).format(new Date(`${date}T00:00:00+09:00`));
}

export default function VenueMeetHeading({ venueRaces, date, items, onJump, dayExtra = null }) {
  const { t, i18n } = useTranslation();
  const raws = venueRaces.map((r) => r.rawData);
  const first = raws[0];
  const grade = gradeConfigOf(first?.raceGrade);
  const title = first?.raceTitle?.normalize("NFKC").trim() || null;
  const dayLabel = getVenueSeriesDayLabel(raws, t);
  const dateText = monthDayText(date, i18n.resolvedLanguage);

  return (
    <div className="venue-meet-heading" data-testid="venue-meet-heading">
      {(grade || title) && (
        <p className="venue-meet-heading__meet">
          {grade && (
            <span
              className="venue-meet-heading__grade"
              style={{ background: grade.color }}
            >
              {grade.label}
            </span>
          )}
          {/* 節タイトルは公式の固有名なので訳さない（i18n-glossary「レース種別」） */}
          {title && (
            <span className="venue-meet-heading__title" translate="no">
              {title}
            </span>
          )}
        </p>
      )}
      <p className="venue-meet-heading__day">
        {dayLabel ? `${dateText} / ${dayLabel}` : dateText}
        {dayExtra}
      </p>
      <nav
        className="venue-meet-heading__races"
        aria-label={t("venueRaceList.title")}
      >
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={`venue-meet-heading__race${item.state ? ` is-${item.state}` : ""}`}
            aria-current={item.state === "next" ? "true" : undefined}
            onClick={() => onJump(index)}
          >
            {item.raceNumber}R
            {/* 金の線だけだと「選んでいるレース」に読めるので締切の時刻を添える（ファン評価 P2） */}
            {item.state === "next" && <small>{item.startTime}</small>}
          </button>
        ))}
      </nav>
    </div>
  );
}
