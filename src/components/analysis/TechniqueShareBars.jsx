/**
 * 枠ごとの決まり手の内訳を、行＝艇の横の100%積み上げ棒で出す（#3258 の #5。G4 T-03 で負け決まり手と共用にするため
 * WinningTechniqueChart.jsx から手を加えずに移した）。chartData の行は { boat_number: 行の札, small, counts, <決まり手>: 割合 }。
 */
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LabelList,
} from "recharts";
import { techniqueColor } from "../../utils/techniqueColors";

// 棒の中の字は 12px のまま（1200px 以上は WinningTechniqueChart.css で 13px。analysis-pc-13px-layout が固定）。
// 図は箱の幅 100% で SVG を縮めないので、指定の px がそのまま画面の px になる。軸の目盛りは指定しない（recharts 3 は周りの字＝16px を使い、
// 13px を指定すると縮む）
const CHART_FONT = 13;
// 棒の中に字を出す最小の幅は字の長さから出す（13px 太字で 1 字約 8px ＋ 余裕 8px。目安、根拠なし）。固定にすると、
// 長い「10%」に合わせた幅で短い「3回」まで消える
const labelFits = (text, width) => width >= text.length * CHART_FONT * 0.62 + 8;

// 凡例の文字は本文色にし、色は横の四角で示す。系列の色（橙・灰）の文字はライトで約2〜2.5:1 と読みにくかった（BOA-711）
const legendText = (value) => <span style={{ color: "var(--text-primary)" }}>{value}</span>;

// 棒の中の文字: 1着が30回未満の枠は回数、それ以外は10%以上の段だけ割合（細い段は書かない）
function segmentLabel(chartData, technique, t) {
  // 積み上げの棒では LabelList の value が積み上げた端の値になるので、行の値から書く
  function SegmentLabel({ x, y, width, height, index }) {
    const row = chartData[index];
    if (!row || width < 26) return null;
    const value = row[technique];
    const text = row.small
      ? row.counts[technique] > 0
        ? t("analysis.wt.countLabel", { count: row.counts[technique] })
        : ""
      : value >= 10
        ? `${Math.round(value)}%`
        : "";
    if (!text || !labelFits(text, width)) return null;
    return (
      <text
        x={x + width / 2}
        y={y + height / 2}
        fill="#fff"
        fontSize={12}
        fontWeight={600}
        stroke="rgba(0,0,0,.35)"
        strokeWidth={2}
        paintOrder="stroke"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {text}
      </text>
    );
  }
  return SegmentLabel;
}

// 行＝艇の横の100%積み上げ（#3258 の #5）。系列の順・色・凡例は以前のまま
export default function TechniqueShareBars({
  chartData,
  allTechniques,
  techniqueLabel,
  t,
}) {
  return (
    // 1行1艇の棒は PC でも 720px まで（間延びさせない）。目盛りは375px でも全部出す（interval={0}。右の余白で 100% を枠に触れさせない）
    <div className="wt-share-bars" style={{ maxWidth: 720 }}>
      <ResponsiveContainer width="100%" height={chartData.length * 40 + 70}>
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 5, right: 24, left: 0, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 100]}
            ticks={[0, 20, 40, 60, 80, 100]}
            interval={0}
            unit="%"
          />
          <YAxis
            type="category"
            dataKey="boat_number"
            width="auto"
            interval={0}
          />
          <Tooltip formatter={(value) => `${value.toFixed(1)}%`} />
          {/* Recharts の文字順ソートを止め、棒と同じ公式順を保つ */}
          <Legend itemSorter={null} formatter={legendText} />
          {allTechniques.map((technique, idx) => (
            <Bar
              key={technique}
              stackId="technique"
              dataKey={technique}
              fill={techniqueColor(technique, idx)}
              name={techniqueLabel(technique)}
            >
              <LabelList content={segmentLabel(chartData, technique, t)} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
