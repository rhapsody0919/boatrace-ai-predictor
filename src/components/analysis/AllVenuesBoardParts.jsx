/**
 * 全国・全場の表（AllVenuesBoard.jsx・AllVenuesTechniqueCard.jsx）の共通の部品。取得の失敗を state に持つ useBoard、
 * カードの枠（題・条件と更新の札・注）、会場名（その会場を選んだ隣のタブへのリンク）と全国の行の見出し
 */
import { Link } from "react-router-dom";
import { localizePath } from "../../pure/localizePath.js";
import { md } from "../../hooks/useAllVenuesBoard.js";

export function VenueHead({ v, tab, t, lang }) {
  const name = t(`venues.${v.venueCode}`);
  const to = `${localizePath("/winning-technique", lang)}?tab=${tab}&venue_code=${v.venueCode}`;
  return (
    <th scope="row" className="avb-venue">
      <Link to={to} translate="no">
        {name}
      </Link>
      <small>
        {v.status === "stale" && t("analysisPage.allVenues.stale", { date: md(v.lastDay) })}
        {v.status === "mismatch" && t("analysisPage.allVenues.updating")}
        {v.status === "ok" && t("analysisPage.allVenues.races", { n: v.n.toLocaleString() })}
      </small>
    </th>
  );
}

export function Card({ id, title, cond, updated, caption, note, children, t }) {
  return (
    <section className="avb-card" id={id}>
      <div className="avb-card-head">
        <h3 className="avb-title">{title}</h3>
        <p className="avb-chip">
          {cond}
          {updated && <span>{t("analysisPage.allVenues.updated", { date: md(updated) })}</span>}
        </p>
      </div>
      <p className="avb-caption">{caption}</p>
      {children}
      <p className="avb-note">{note}</p>
    </section>
  );
}

/** excluded は全国から外した会場の名前（書き直しの途中・止まった・行の無い会場）。黙って24会場の全国に見せない */
export function NationalHead({ national, excluded, t }) {
  return (
    <th scope="row" className="avb-venue">
      {t("analysisPage.allVenues.national")}
      {excluded.length > 0 && (
        <small>
          {t("analysisPage.allVenues.nationalPartial", {
            n: national.venueCount,
            names: excluded.join(t("analysisPage.allVenues.sep")),
          })}
        </small>
      )}
      <small>{t("analysisPage.allVenues.races", { n: national.n.toLocaleString() })}</small>
    </th>
  );
}
