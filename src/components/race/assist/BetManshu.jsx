import BaseBar from "./BaseBar";
import ScopeTable from "./ScopeTable";
import { TermButton } from "./SheetButtons";
import { classLineup, sameClassLabel } from "../../../utils/assistModel";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { comma } from "./lensSummaryFormat";

/**
 * 買い目レンズの「万舟の割合」（同じ級の並び・類似レース。全国の点線・当地の点線と比べる）。
 * 中身（BetManshuBody）は /my のレースボードの部品でも使うので、見出しの箱（BetManshuSection）と分ける。
 * m は思考アシストの要約の買い目（assistPageSummary の summaryBet）。同じ級の並びか全国の値が無ければ何も出さない
 */
export function BetManshuBody({ m }) {
  const { scope, national, similar, venueAll, venue, classes, sim } = m;
  if (!scope || !national) return null;
  const baseM = national.manshu / national.payout_known;
  const refM =
    venueAll?.payout_known && venue
      ? venueAll.manshu / venueAll.payout_known
      : null;
  const simLabel = similar
    ? C.similarLabel(similar.n, similar.allInLayer)
    : null;
  return (
    <>
      <p className="ta-note">
        {refM != null ? C.baseLegendRef(venue) : C.baseLegend}
      </p>
      <ScopeTable
        scope={scope}
        similarN={similar?.n ?? null}
        similarConditions={sim?.conditions ?? null}
        classes={classes}
        lineup={classLineup(classes, 1)}
      />
      <BaseBar
        label={`${sameClassLabel(scope)} ${comma(scope.cell.n)}件${scope.few ? `・${C.roughFew}` : ""}`}
        k={scope.cell.manshu}
        n={scope.cell.payout_known}
        base={baseM}
        refRate={refM}
        few={scope.few}
      />
      {similar && (
        <BaseBar
          label={simLabel}
          k={similar.manshu.k}
          n={similar.manshu.n}
          base={baseM}
          refRate={refM}
        />
      )}
    </>
  );
}

export function BetManshuSection({ m }) {
  if (!m.scope || !m.national) return null;
  return (
    <section className="ta-box">
      <h3 className="ta-h3-row">
        {C.manshuHeading}
        <TermButton term="万舟" />
      </h3>
      <BetManshuBody m={m} />
    </section>
  );
}
