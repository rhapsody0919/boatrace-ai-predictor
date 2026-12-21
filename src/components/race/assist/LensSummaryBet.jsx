import BetSummary from "./BetSummary";
import BetTypeCompare from "./BetTypeCompare";
import BetTypeTabs from "./BetTypeTabs";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { TermButton } from "./SheetButtons";
import { BetManshuSection } from "./BetManshu";
import { BetSimTopSection } from "./BetSimTop";

export function BetLensSummary({ m }) {
  const { bet, similar } = m;
  return (
    <>
      {/* 券種で比べる（同じ候補）と券種のタブ（BOA-990、承認モック 画面1） */}
      <BetTypeCompare
        rows={bet.compare}
        betType={bet.summary.betType}
        onBetType={(id) => bet.onBetType(id, "compare")}
      />
      <section className="ta-box">
        <div className="ta-bettype-side">
          <BetTypeTabs
            betType={bet.summary.betType}
            onBetType={(id) => bet.onBetType(id, "tab")}
          />
        </div>
        <h3 className="ta-h3-row">
          {C.betBoxHeading(bet.points)}
          <TermButton term="合成オッズ" />
        </h3>
        <BetSummary
          {...bet.summary}
          similarTri={similar?.tri ?? null}
          similarN={similar?.n ?? null}
        />
      </section>
      <BetManshuSection m={m} />
      <BetSimTopSection m={m} />
    </>
  );
}
