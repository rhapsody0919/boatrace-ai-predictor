import { ROUND_LABEL } from "../../../utils/assistModel";
import { judgeGap, judgeLabelKey } from "../../../utils/analogyFacts";
import { factDiffPoints } from "../../../utils/assistSummary";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { TheoryButton } from "./SheetButtons";

/** 値の行の「（全体 54.6%）」は塊のまま折り返さない（375px で「全体」と値の間で折れる。CSS を足さず inline） */
const valueParts = (text) => {
  const i = text.indexOf("（全体");
  return i < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <span style={{ whiteSpace: "nowrap" }}>{text.slice(i)}</span>
    </>
  );
};

/**
 * 差がつく材料の札（target の着順）。題は「項目名 6艇中◯位」（間は全角の空き）、今日6艇で一番上か一番下の材料には、そのときの
 * 件数・率・全体との差を添える。押すとセオリーカード（TC-F）で、一番良いとき・一番悪いときの割合と件数が出る。
 * 金の縦線と差の金の字は、ぶれ幅が重ならない材料（gold）だけ。重なる材料（unclear）は灰で、差の行の後ろに小さい灰の字で理由を添える（G1 束10a・続き）
 */
export default function FactChips({ chips, base, round, boat, target = 1 }) {
  return (
    <div className="ta-chips">
      {chips.map((c) => {
        const name = C.factNames[c.key];
        return (
          <TheoryButton
            key={c.key}
            id={`TC-F:${boat}:${c.key}`}
            name={C.theoryFactTitle(name, boat)}
            boat={boat}
            className={`ta-chip${c.gold ? " ta-chip-hit" : ""}${c.hit ? "" : " ta-chip-off"}`}
          >
            <span>
              <b className="ta-chip-name">{name}</b>
              {c.rank && (
                <>
                  {"　"}
                  <b className="ta-chip-rank">
                    {C.factRank(
                      c.rank,
                      c.bucket === 6 ? C.factWords[c.bad] : null,
                    )}
                  </b>
                </>
              )}
            </span>
            {c.hit ? (
              <>
                <span className="ta-num">
                  {valueParts(
                    C.factValue(
                      (c.rate * 100).toFixed(1),
                      c.pair[1],
                      base,
                      target,
                    ),
                  )}
                </span>
                <span className={`ta-num${c.gold ? " ta-th-hit" : ""}`}>
                  {C.factDiff(factDiffPoints(c.rate, base))}
                </span>
                {c.level === "unclear" && (
                  <span className="ta-chip-reason">
                    {C.factReason[judgeLabelKey(judgeGap(c.best, c.worst), c.best, c.worst)]}
                  </span>
                )}
              </>
            ) : (
              (c.off || !c.rank) && (
                <span className="ta-num">
                  {c.off
                    ? C.factFinalOff(ROUND_LABEL[round] ?? "")
                    : C.factNoToday}
                </span>
              )
            )}
            {c.level !== "none" && (
              <span className="ta-chip-level">詳しく ›</span>
            )}
          </TheoryButton>
        );
      })}
    </div>
  );
}
