/**
 * 全国・全場の表（/winning-technique のタブ、候補④。オーナー 2026-12-04 承認、docs/design/wt-all-venues-board/spec.md）。
 * 1段目（全幅）にスリット隊形×コース（AllVenuesSlitCard.jsx、段3）。その下に全場の出目と全場の決まり手を、全国の行を先頭に24会場を場コード順で並べる（並べ替えない）。375px は縦に積み、
 * 上に飛び先。会場名から、その会場を選んだ「出目分布」「決まり手」のタブへ移る（案B の条件）。
 * 書き直しの最中・止まった会場は「—」で出して全国から外す（集計は src/pure/allVenuesBoard.js）。
 * 決まり手の印は良し悪しの色を使わず太字と全国との差（R3）。30件未満の会場は灰の字
 */
import { useTranslation } from "react-i18next";
import { getAllVenuesOutcomeBoard } from "../../services/venueQueries3.js";
import InlineFetchError from "../InlineFetchError";
import AllVenuesTechniqueCard from "./AllVenuesTechniqueCard";
import AllVenuesSlitCard from "./AllVenuesSlitCard";
import { Card, NationalHead, VenueHead } from "./AllVenuesBoardParts";
import { MIN_N, excludedNames, p1, useAllVenuesBoard } from "../../hooks/useAllVenuesBoard.js";
import "./AllVenuesBoard.css";

function OutcomeRow({ v, head, national = false, selected = false }) {
  const ok = national || v.status === "ok";
  const few = ok && v.n < MIN_N;
  const cls = [national && "avb-national", few && "avb-few", selected && "avb-selected"].filter(Boolean).join(" ");
  return (
    <tr className={cls || undefined}>
      {head}
      <td>{ok ? <b>{p1(v.rate123)}%</b> : "—"}</td>
      {[0, 1].map((i) => (
        <td key={i}>
          {ok && v.others ? (
            <>
              <b>{v.others[i].combo}</b>
              <small>{p1(v.others[i].rate)}%</small>
            </>
          ) : (
            "—"
          )}
        </td>
      ))}
    </tr>
  );
}

function OutcomeCard({ lang, t, selected }) {
  const { board, error, retry } = useAllVenuesBoard(getAllVenuesOutcomeBoard);
  const a = (k, o) => t(`analysisPage.allVenues.${k}`, o);
  return (
    <Card id="avb-outcome" title={a("outcome.title")} cond={a("cond", { n: board?.national.venueCount ?? 24 })} updated={board?.latestDay} caption={a("outcome.caption")} note={a("outcome.note")} t={t}>
      {error && <InlineFetchError message={t("analysis.dataLoadError")} onRetry={retry} />}
      {board && (
        <table className="avb-table avb-outcome">
          <thead>
            <tr>
              <th scope="col" className="avb-venue">{a("venue")}</th>
              <th scope="col">1-2-3</th>
              <th scope="col" colSpan={2}>{a("outcome.others")}</th>
            </tr>
          </thead>
          <tbody>
            <OutcomeRow v={board.national} national head={<NationalHead national={board.national} excluded={excludedNames(board, t)} t={t} />} />
            {board.venues.map((v) => (
              <OutcomeRow key={v.venueCode} v={v} selected={v.venueCode === selected} head={<VenueHead v={v} tab="outcome" t={t} lang={lang} />} />
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** initialVenueCode は ?venue_code=（その会場の行を強調する） */
export default function AllVenuesBoard({ initialVenueCode = null }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage;
  const selected = initialVenueCode == null ? null : Number(initialVenueCode);
  return (
    <div className="avb">
      <p className="avb-lead">{t("analysisPage.allVenues.lead")}</p>
      <nav className="avb-jump" aria-label={t("analysisPage.allVenues.jumpLabel")}>
        <a href="#avb-slit">{t("analysisPage.allVenues.jumpSlit")}</a>
        <a href="#avb-outcome">{t("analysisPage.allVenues.jumpOutcome")}</a>
        <a href="#avb-technique">{t("analysisPage.allVenues.jumpTechnique")}</a>
      </nav>
      <AllVenuesSlitCard t={t} />
      <div className="avb-grid">
        <OutcomeCard lang={lang} t={t} selected={selected} />
        <AllVenuesTechniqueCard lang={lang} t={t} selected={selected} />
      </div>
      <p className="avb-disclaimer">{t("dataTable.tableDisclaimer")}</p>
      <p className="avb-disclaimer">{t("home.aiIntro.ageNotice")}</p>
    </div>
  );
}
