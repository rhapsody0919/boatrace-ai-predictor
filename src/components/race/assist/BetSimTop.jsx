import { TermButton } from "./SheetButtons";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";

// 回数と母数は「N件中n件」（「n/N」は日付に読める。docs/knowledge/number-wording.md、2026-12-02）。
// thinkingAssistCopy.js は大きさの上限にあるのでここに置く
const simTopCount = (k, n) => `${n.toLocaleString("ja-JP")}件中${k}件`;

/**
 * 買い目レンズの「類似レースでよく出た3連単」（件数は過去、オッズ・人気は今日の値）。
 * 中身（BetSimTopBody）は /my のレースボードの部品でも使うので、見出しの箱（BetSimTopSection）と分ける。
 * m は思考アシストの要約の買い目（assistPageSummary の summaryBet）。類似レースが無いか上位が空なら何も出さない
 */
export function BetSimTopBody({ m }) {
  const { bet, similar } = m;
  if (!similar || similar.topTrifecta.length === 0) return null;
  return (
    <>
      {/* 件数は過去、オッズ・人気は今日の値（BOA-808 P3） */}
      <p className="ta-note ta-num">
        {C.simTopNote(similar.n, bet.oddsAt, bet.finished, bet.trifectaFinal)}
      </p>
      <table className="ta-table">
        <thead>
          <tr>
            <th scope="col">{C.colTicket}</th>
            <th scope="col">{C.colCount}</th>
            <th scope="col">{C.colOdds}</th>
            <th scope="col">{C.colPopularity}</th>
          </tr>
        </thead>
        <tbody>
          {similar.topTrifecta.map(([x, k]) => {
            const key = x.join("-");
            const odds = bet.trifecta?.[key];
            const rank = bet.ranks.get(key);
            return (
              <tr key={key}>
                <td className="ta-num">{key}</td>
                <td className="ta-num">{simTopCount(k, similar.n)}</td>
                <td className="ta-num">
                  {odds == null ? "—" : C.oddsTimes(odds)}
                </td>
                <td className="ta-num">{rank ? C.popularity(rank) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function BetSimTopSection({ m }) {
  const { similar } = m;
  if (!similar || similar.topTrifecta.length === 0) return null;
  return (
    <section className="ta-box">
      <h3 className="ta-h3-row">
        {C.simTopHeading(C.similarLabel(similar.n, similar.allInLayer))}
        <TermButton term="類似レース" />
      </h3>
      <BetSimTopBody m={m} />
    </section>
  );
}
