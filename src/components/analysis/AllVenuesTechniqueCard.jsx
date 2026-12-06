/**
 * 全国・全場の表の「全場の決まり手」（候補④）。列は公式の順、全国の行が先頭、会場は場コード順。
 * 印は逃げ・まくり・まくり差しだけで、良し悪しの色を使わず太字と、差（pt）だけを小さな札で囲む（R3。セル全体は囲まない、
 * 選んだ会場の行の枠と道具を分ける。design-system.md 表とグラフ 3）。30件未満の会場は灰の字で印なし
 */
import { getAllVenuesTechniqueBoard } from "../../services/venueQueries3.js";
import { OFFICIAL_TECHNIQUE_ORDER } from "../../utils/techniqueColors";
import { TECHNIQUE_KEY_BY_NAME } from "../../pure/raceIndicatorText.js";
import InlineFetchError from "../InlineFetchError";
import { Card, NationalHead, VenueHead } from "./AllVenuesBoardParts";
import { MIN_N, excludedNames, p1, useAllVenuesBoard } from "../../hooks/useAllVenuesBoard.js";

const loadTechnique = () => getAllVenuesTechniqueBoard(OFFICIAL_TECHNIQUE_ORDER);

function TechCells({ cells, few, t }) {
  return cells.map((c) => (
    <td key={c.technique} className={c.mark && !few ? "avb-mark" : undefined}>
      {c.technique === "恵まれ" ? t("analysisPage.allVenues.technique.times", { n: c.count }) : p1(c.rate)}
      {c.mark && !few && (
        <small className="avb-diff">
          {t("analysisPage.allVenues.technique.diff", { d: `${c.mark.diff >= 0 ? "+" : "−"}${Math.abs(c.mark.diff).toFixed(1)}` })}
        </small>
      )}
    </td>
  ));
}

export default function AllVenuesTechniqueCard({ lang, t, selected }) {
  const { board, error, retry } = useAllVenuesBoard(loadTechnique);
  const a = (k, o) => t(`analysisPage.allVenues.${k}`, o);
  const natCells = board && OFFICIAL_TECHNIQUE_ORDER.map((tq) => ({ technique: tq, count: board.national.counts[tq], rate: board.national.rates[tq] }));
  return (
    <Card id="avb-technique" title={a("technique.title")} cond={a("technique.cond", { n: board?.national.venueCount ?? 24 })} updated={board?.venues.find((v) => v.periodTo)?.periodTo} caption={a("technique.caption")} note={a("technique.note")} t={t}>
      {error && <InlineFetchError message={t("analysis.dataLoadError")} onRetry={retry} />}
      {board && (
        <table className="avb-table avb-technique">
          <thead>
            <tr>
              <th scope="col" className="avb-venue">{a("venue")}</th>
              {OFFICIAL_TECHNIQUE_ORDER.map((tq) => (
                <th scope="col" key={tq}>{t(`techniques.${TECHNIQUE_KEY_BY_NAME[tq]}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="avb-national">
              <NationalHead national={board.national} excluded={excludedNames(board, t)} t={t} />
              <TechCells cells={natCells} few={false} t={t} />
            </tr>
            {board.venues.map((v) => (
              <tr key={v.venueCode} className={[v.status === "ok" && v.n < MIN_N && "avb-few", v.venueCode === selected && "avb-selected"].filter(Boolean).join(" ") || undefined}>
                <VenueHead v={v} tab="technique" t={t} lang={lang} />
                {v.status === "ok" ? <TechCells cells={v.cells} few={v.n < MIN_N} t={t} /> : <td colSpan={6}>—</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
