/**
 * 「人気と実際の勝ち数」の札の置き場（成績・調子の欄）。2列でないときは平均STの札の下、
 * PC の2列（.racer-stats-pc-pair）では右の列の「条件別の成績」の下で、右の列を1つの入れ物にまとめる。
 * レース条件別の成績（BOA-336）はフィルタに連動しない（全会場・全条件の履歴から集計）
 */
import RacerConditionStats from "./RacerConditionStats";
import RacerPopularityRecordCard from "./RacerPopularityRecordCard";
import { racerStatsClassName } from "./racerStatsLayout";
import { useMinWidth } from "../../hooks/useMinWidth.js";
import { isRacerPopularityEnabled } from "../../config/featureFlags.js";

function useSideColumn(chartData, history) {
  const isPc = useMinWidth(1200);
  // 旗が切の間は今の並びのまま（右の列の入れ物も足さない）
  return isRacerPopularityEnabled() && isPc && racerStatsClassName(chartData, history).includes("racer-stats-pc-pair");
}

export function PopularityUnderStatCards({ racerId, chartData, history }) {
  return useSideColumn(chartData, history) ? null : <RacerPopularityRecordCard racerId={racerId} />;
}

export function ConditionColumn({ history, racerId, chartData }) {
  if (!useSideColumn(chartData, history)) return <RacerConditionStats history={history} />;
  return (
    <div className="racer-stats-side">
      <RacerConditionStats history={history} />
      <RacerPopularityRecordCard racerId={racerId} />
    </div>
  );
}
