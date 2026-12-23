import { useCallback, useEffect, useState } from "react";
import { getAllRacersTermStatsForRank } from "../../services/racerQueries11.js";
import { buildRankView } from "../../pure/racerRankView.js";
import { A1_RULE, a1WinRateLine, termEndOf, termRankRows } from "../../pure/racerTermRank.js";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";

/**
 * 選手ページの「全国順位」の今期のタブ（オーナー承認 2026-12-21、案 v2。案は private の racer-term-progress）。
 * 今期（集計中の期）の全選手の racer_term_stats から、勝率・2連対率の順位と、A1 の条件と今の値の表を出す。
 * 「A1 見込み」のような文字の判定は出さない（期の途中の上位20%は、期の終わりの級と約4人に1人ずれた。data-scientist 2026-12-21）。
 * 平均ST・1コースの1着率は racer_term_stats に無いので出さない。
 */

const TERM_METRIC_KEYS = ["winRate", "top2Rate"];

const TERM_HINTS = {
  sub: "当サイトが公式の成績から集計した、今期の途中の値です。公式の級は期の終わりに、全選手の成績で決まります。順位は今期30走以上の選手の中で数えています。",
  table:
    "A1 になるのは、期の終わりに出走90走以上・2連対率30%以上・3連対率40%以上・事故率0.70以下を満たし、勝率が全選手の上位20%に入る選手です。表は今期の途中の値で、線も値も期の終わりまで変わります。過去2期では、期の初めから50日目に勝率が上位20%だった選手の約4人に1人が、期の終わりの級とずれました。事故率は不良航法の2点を含まないので、公式より低いことがあります。",
};

/** 今期の全選手を読み、本人の行・順位の組み立て・上位20%の線を返す。今期のタブを開いて中身が描かれたときだけ呼ばれる */
function useTermRankViews(racerId, today) {
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getAllRacersTermStatsForRank(today)
      .then(({ termStart, rows }) => {
        if (cancelled) return;
        const rankRows = termRankRows(rows);
        const me = rankRows.find((r) => r.racer_id === Number(racerId)) ?? null;
        const views = Object.fromEntries(
          TERM_METRIC_KEYS.map((k) => [k, buildRankView(k, rankRows, Number(racerId), { iterations: 300 })]),
        );
        setState({ status: "ready", termStart, me, views, line: a1WinRateLine(rankRows), lineOf: rankRows.length });
      })
      .catch((error) => {
        if (!cancelled) setState({ status: "error", error });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, today, attempt]);
  // 取り直すときだけ読み込み中に戻す
  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((a) => a + 1);
  }, []);
  return [state, retry];
}

const pct1 = (v) => (v === null ? "—" : `${v.toFixed(1)}%`);

/** A1 の条件と今の値の表。判定の文字・色は付けない（値と条件を並べるだけ） */
function TermConditionTable({ me, line, lineOf, termStart, today }) {
  const { end, days } = termEndOf(termStart, today);
  const endLabel = `${end.slice(0, 4)}/${Number(end.slice(5, 7))}/${Number(end.slice(8, 10))}`;
  const rows = [
    ["勝率", me.win_rate === null ? "—" : me.win_rate.toFixed(2), `上位${A1_RULE.topShare * 100}%以内`, `出走のある${lineOf.toLocaleString()}人の中${line === null ? "" : `・今の線 ${line.toFixed(2)}`}`],
    ["出走", `${me.starts}走`, `${A1_RULE.minStarts}走以上`, `期の終わり ${endLabel} まで${days}日`],
    ["2連対率", pct1(me.top2_rate), `${A1_RULE.minTop2Rate}%以上`, null],
    ["3連対率", pct1(me.top3_rate), `${A1_RULE.minTop3Rate}%以上`, null],
    // 目安なのは今の値の側（不良航法の2点が入らず、公式より低いことがある）。条件の 0.70 は目安ではない
    ["事故率", me.accident_rate === null ? "—" : me.accident_rate.toFixed(2), `${A1_RULE.maxAccidentRate.toFixed(2)}以下`, "今の値は目安"],
  ];
  return (
    <div className="racer-rank-cond-wrap">
      <h3>
        A1 の条件と今の値
        <TermHintButton termKey="racerRank-termA1" explanation={TERM_HINTS.table} />
      </h3>
      <table className="racer-rank-cond" data-testid="racer-rank-cond">
        <thead>
          <tr>
            <th scope="col" aria-label="指標" />
            <th scope="col" className="racer-rank-cond-v">今の値</th>
            <th scope="col">A1 の条件</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value, rule, note]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td className="racer-rank-cond-v">{value}</td>
              <td className="racer-rank-cond-l">
                {rule}
                {note && <span className="racer-rank-cond-note">（{note}）</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


/**
 * 今期のタブの中身。タブを開いてから読む。今期の出走が無い選手はそう書く。
 * 指標の行（帯）は節（RacerRankSection）の MetricRow を renderRows で受け取り、確定の期のタブと同じ形で描く
 */
export default function RacerRankTerm({ racerId, today, bandHint, renderRows }) {
  const [state, retry] = useTermRankViews(racerId, today);
  if (state.status === "error") return <InlineFetchError onRetry={retry} />;
  // 届く前も場所を取る（タブを押した瞬間にカードが縮んでから伸びない）
  if (state.status !== "ready") return <p className="racer-rank-sub racer-rank-term-loading">今期の全選手の成績を読み込み中...</p>;
  const { me, views, line, lineOf, termStart } = state;
  const { end } = termEndOf(termStart, today);
  // この期の成績で決まる級が当たる時期（4/30 に終わる期は同じ年の7月から、10/31 に終わる期は翌年の1月から）
  const appliesFrom = end.endsWith("-04-30") ? `${end.slice(0, 4)}/07` : `${Number(end.slice(0, 4)) + 1}/01`;
  if (!me) return <p className="racer-rank-sub">今期の出走はまだありません</p>;
  const of = views.winRate?.of ?? views.top2Rate?.of;
  return (
    <>
      <p className="racer-rank-sub">
        {appliesFrom} からの級を決める期（{termStart.replaceAll("-", "/")}〜{end.replaceAll("-", "/")}）の途中の成績{of ? `。順位は30走以上の${of.toLocaleString()}人の中` : ""}
        <TermHintButton termKey="racerRank-termSub" explanation={TERM_HINTS.sub} />
      </p>
      <div className="racer-rank-term">
        <div>
          <TermConditionTable me={me} line={line} lineOf={lineOf} termStart={termStart} today={today} />
          <p className="racer-rank-foot">期の途中の値で、期の終わりまで変わります。過去の成績を並べたもので、結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。</p>
        </div>
        <div>
          <p className="racer-rank-legend">
            <span><i className="racer-rank-sw racer-rank-sw--dot" />この選手</span>
            <span><i className="racer-rank-sw racer-rank-sw--band" />順位の幅<TermHintButton termKey="racerRank-band" explanation={bandHint} /></span>
            <span><i className="racer-rank-sw racer-rank-sw--a1" />全選手の上位20%の線</span>
            <span><i className="racer-rank-sw racer-rank-sw--med" />全選手の中央</span>
            <span><i className="racer-rank-sw racer-rank-sw--bar" />棒は全選手の人数（値ごと）</span>
          </p>
          <ul className="racer-rank-term-rows">{renderRows(TERM_METRIC_KEYS, views, line)}</ul>
        </div>
      </div>
    </>
  );
}
