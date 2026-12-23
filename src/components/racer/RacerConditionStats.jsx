import { useMemo } from "react";
import { aggregateRacerConditionStats } from "../../utils/racerConditionStats";
import { formatPercent } from "../../utils/formatters";
import {
  COND_RATE_MIN_RUNS,
  isConditionDiffSignificant,
} from "../../pure/racerConditionDiff.js";
import TermHintButton from "../race/TermHintButton";
import { racerAllPeriodLabel } from "../../pure/racerHistoryWindow.js";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay.js";
import "./RacerConditionStats.css";

// 全体との差（pt、小数第1位）。何との差かが読めるよう「全体比」を添える（オーナー決定 2026-12-03）。全角のマイナス記号（−）を使う（レース詳細の前期欄と同じ）
function DiffLabel({ rate, base }) {
  if (rate === null || base === null) return null;
  const diff = Math.round((rate - base) * 1000) / 10;
  const abs = Math.abs(diff).toFixed(1);
  if (diff === 0) return <span className="racer-cond-diff">全体比 ±{abs}pt</span>;
  return (
    <span className={`racer-cond-diff ${diff > 0 ? "is-better" : "is-worse"}`}>
      {diff > 0 ? `全体比 +${abs}pt` : `全体比 −${abs}pt`}
    </span>
  );
}

// showDiff は呼び出し側が「条件の走対それ以外の走で |z|≥1.96」を通したときだけ true にする
function RateCell({ rate, base, showDiff }) {
  return (
    <td>
      {rate !== null ? formatPercent(rate) : "-"}
      {showDiff && <DiffLabel rate={rate} base={base} />}
    </td>
  );
}

// 30走未満の行も率を出し、薄い字にする（出走数は2列目。率は30走未満も走数つきで出す、オーナー 2026-11-24・12-17）。
// 全体との差は付けない（isConditionDiffSignificant が30走未満を通さない）
const fewRunsClass = (row) => (row.n < COND_RATE_MIN_RUNS ? "racer-cond-row--few" : undefined);

function ConditionRateCells({ row, overall }) {
  const significant = (key) =>
    isConditionDiffSignificant(
      { n: row.n, hits: row[key] },
      { n: overall.n, hits: overall[key] },
    );
  return (
    <>
      <RateCell
        rate={row.winRate}
        base={overall.winRate}
        showDiff={significant("win")}
      />
      <RateCell
        rate={row.top2Rate}
        base={overall.top2Rate}
        showDiff={significant("top2")}
      />
      <RateCell
        rate={row.top3Rate}
        base={overall.top3Rate}
        showDiff={significant("top3")}
      />
    </>
  );
}

/**
 * 選手ページの「レース条件別の成績」（BOA-336）。天候・風速・波高ごとの成績を行に並べ、
 * 本人の全体との差を緑／赤＋符号つきの数字（+3.2pt）で出す（30走以上で、その条件対それ以外の差が |z|≥1.96 の率だけ）。会場・枠番などのフィルタには連動しない。
 *
 * @param {{history: Array|null}} props getRacerRaceHistory() の戻り値。読み込み中・失敗は null
 */
export default function RacerConditionStats({ history }) {
  const stats = useMemo(
    () => (history ? aggregateRacerConditionStats(history) : null),
    [history],
  );
  if (!stats || stats.rows.length === 0) return null;
  const { overall, rows } = stats;
  // 全期間の初日は直書きしない（取得の窓と当サイトの記録の始まりの遅い方、period-units spec §5 の5）
  const all = racerAllPeriodLabel({ recordFrom: RACE_PAGE_FROM, now: new Date() });

  // 小見出し（天候・風速・波高）の行を、その条件の最初の行の前に挟む
  const body = [];
  let lastGroup = null;
  for (const row of rows) {
    if (row.group !== lastGroup) {
      body.push(
        <tr key={`group-${row.group}`} className="racer-cond-group">
          <td colSpan={5}>{row.group}</td>
        </tr>,
      );
      lastGroup = row.group;
    }
    body.push(
      <tr key={row.key} className={fewRunsClass(row)}>
        <td>{row.label}</td>
        <td>{row.n}</td>
        <ConditionRateCells row={row} overall={overall} />
      </tr>,
    );
  }

  return (
    <div className="racer-technique-profile racer-cond-stats">
      <h3>
        レース条件別の成績
        {/* 期間と判定の説明は「?」へ、札で期間を残す（案B、オーナー 2026-11-30） */}
        <span className="period-tag">
          {all.tag}・{overall.n}走
        </span>
        <TermHintButton
          termKey="racerConditionStats"
          period={all.since}
        />
      </h3>
      <div className="table-wrapper">
        <table className="racer-return-rate-table racer-cond-table">
          <thead>
            <tr>
              <th>条件</th>
              <th>出走数</th>
              <th>1着率</th>
              <th>2連率</th>
              <th>3連率</th>
            </tr>
          </thead>
          <tbody>
            <tr className={["racer-cond-overall", fewRunsClass(overall)].filter(Boolean).join(" ")}>
              <td>全体</td>
              <td>{overall.n}</td>
              <RateCell rate={overall.winRate} />
              <RateCell rate={overall.top2Rate} />
              <RateCell rate={overall.top3Rate} />
            </tr>
            {body}
          </tbody>
        </table>
      </div>
    </div>
  );
}
