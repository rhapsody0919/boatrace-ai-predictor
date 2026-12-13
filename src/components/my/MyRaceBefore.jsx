import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import { useRaceAnalysisData } from "../../hooks/useRaceAnalysisData";
import { buildBeforeRows } from "../../pure/myRaceBeforeRows.js";
import { parseRaceId } from "../../pure/raceId.js";
import { translatePartName } from "../../pure/raceIndicatorText.js";
import { getBoatChipBackground, BOAT_COLORS } from "../../utils/colors";
import { formatExhibitionSt } from "../../utils/formatters";
import "./MyRaceBefore.css";

/**
 * /my のレースボード「直前情報」（race-board.md §3 `myRace.before`）: 6艇の展示タイム・展示 ST・部品交換。
 * 取りは直前情報タブと同じ useRaceAnalysisData（キャッシュ共有）。展示の前は「展示前」。取得の失敗は InlineFetchError
 */
export default function MyRaceBefore({ raceId }) {
  const { t } = useTranslation();
  const analysis = useRaceAnalysisData(raceId, { venueCode: parseRaceId(raceId)?.venueCode ?? null });
  // 11の取りのうち使う3つの失敗だけ見る（ほかの失敗で部品を落とさない）
  const { exhibitionTime: exFailed, stPredictability: stFailed, motorMaintenance: mtFailed } = analysis.failed;
  if (exFailed || stFailed || mtFailed) return <InlineFetchError onRetry={analysis.reload} />;
  if (analysis.pending.exhibitionTime || analysis.pending.stPredictability || analysis.pending.motorMaintenance) {
    return <div className="my-before my-before--loading my-part-loading" aria-hidden="true" />;
  }
  const { rows, fastest, exhibited } = buildBeforeRows({
    exhibitionTime: analysis.exhibitionTime, stRows: analysis.stPredictability, maintenance: analysis.motorMaintenance,
  });
  const dash = "—";
  // 展示の前は空の表を出さず、一言だけ（既定の先頭の部品が空の6行で場所を取らないように。ファン評価 P2）
  if (!exhibited) return <p className="my-before__note" data-testid="my-race-before">{t("myBoard.raceBody.before.notYet")}</p>;
  return (
    <div className="my-before" data-testid="my-race-before">
      <table className="my-before__table">
        <thead>
          <tr>
            <th scope="col">{t("myBoard.raceBody.before.boat")}</th>
            <th scope="col">{t("myBoard.raceBody.before.time")}</th>
            <th scope="col">{t("myBoard.raceBody.before.st")}</th>
            <th scope="col">{t("myBoard.raceBody.before.parts")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const st = formatExhibitionSt(r.st, r.stFlag);
            const parts = [...r.parts.map((p) => translatePartName(t, p)), ...(r.propeller ? [t("analysis.motor.propellerChanged")] : [])];
            return (
              <tr key={r.boat}>
                <th scope="row">
                  <span className="my-before__boat" style={{ background: getBoatChipBackground(r.boat), color: BOAT_COLORS[r.boat].text }}>{r.boat}</span>
                </th>
                <td className={fastest.includes(r.boat) ? "my-before__best" : undefined}>
                  {r.time === null ? dash : r.time.toFixed(2)}
                  {fastest.includes(r.boat) && <b className="my-before__mark">{t("beforeInfo.exhibitionFastestMark")}</b>}
                </td>
                <td title={r.stFlag ? t("dataTable.exStFlagTitle") : undefined}>{st ?? dash}</td>
                <td className="my-before__parts">{parts.length > 0 ? parts.join(t("listSeparator")) : dash}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
