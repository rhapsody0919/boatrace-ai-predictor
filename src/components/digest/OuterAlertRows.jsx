/**
 * 「外枠が絡みやすいレース」の1行と一覧（OuterAlertSection.jsx と AI予想ページが使う）。見た目は OuterAlertSection.css。
 */
// i18n-allow-file: ja だけ（呼び出し側が ja のときだけ描く）
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import BoatBadge from "../race/BoatBadge";
import RacerLabelBundle from "../racer/RacerLabelBundle.jsx";
import { useRacerLabelsByRow } from "../../hooks/useRacerLabelsByRow.js";
import { alertResultLabel as resultLabel, PAST_LABEL, pct } from "../../pure/outerAlert.js";

const fmt = (n) => n.toLocaleString("ja-JP");

/** 1レース1行（オーナー 12/16 案C）。締切前は右に3着内の見込み%と過去の「N件中n件」、締切の後は着と事前の見込み% */
export function AlertRow({ it, entries, result = null, labels = [] }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const tab = result ? "result" : "aiPrediction";
  const e = entries.get(it.race_id)?.get(it.boat);
  return (
    <li>
      <Link
        to={localize(`/race/${it.race_id}?tab=${tab}`)}
        className="outer-alert__row"
      >
        <b className="outer-alert__time">{it.start_time ?? "—"}</b>
        <span className="outer-alert__who">
          <span className="outer-alert__race" translate="no">
            {t(`venues.${it.venue_code}`)} {it.race_number}R
          </span>
          <span className="outer-alert__boat">
            <span role="img" aria-label={`${it.boat}号艇`} data-testid="outer-alert-boat">
              <BoatBadge n={it.boat} size="sm" />
            </span>
            {e && (
              <>
                <b translate="no">{e.name}</b>{" "}
                <small className="outer-alert__nw">{e.grade}</small>
              </>
            )}
          </span>
          <RacerLabelBundle labels={labels} flat />
        </span>
        <span className="outer-alert__fig">
          {result ? (
            <span className={`outer-alert__rank${result.hit ? " outer-alert__rank--hit" : ""}`} data-testid="outer-alert-result">
              {result.hit ? "✓ " : ""}
              {result.text}
            </span>
          ) : (
            <b className="outer-alert__pct">{pct(it.past.hit, it.past.n)}</b>
          )}
        </span>
        {/* 呼び名は行の下の段（右の列に入れると選手名が折れる） */}
        <small className="outer-alert__past">
          {PAST_LABEL} {result ? pct(it.past.hit, it.past.n) : <span className="outer-alert__nw">{fmt(it.past.n)}件中{fmt(it.past.hit)}件</span>}
        </small>
      </Link>
    </li>
  );
}

export function AlertList({ items, entries, finish = null }) {
  const { labels, ready } = useRacerLabelsByRow(items, { rookie: false }); // 外枠の警報は新人の艇を除く（新人の札と食い違うので出さない）
  if (!ready) return <ol className="outer-alert__list" aria-busy="true" style={{ minHeight: `${items.length * 5}rem` }} />;
  return (
    <ol className="outer-alert__list">
      {items.map((it) => (
        <AlertRow
          key={`${it.race_id}-${it.boat}`}
          it={it}
          entries={entries}
          result={finish && resultLabel(it, finish)}
          labels={labels.get(`${it.race_id}:${it.boat}`)}
        />
      ))}
    </ol>
  );
}
