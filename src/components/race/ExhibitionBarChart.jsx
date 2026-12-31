import {
  BarChart,
  Bar,
  Cell,
  LabelList,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import BandWrapAxisTick from "../BandWrapAxisTick";
import { BOAT_COLORS } from "../../utils/colors";

export default function ExhibitionBarChart({
  t,
  exhibitionLeadData,
  renderExhibitionLabel,
  pc,
}) {
  return (
    // PC は左のスタート展示と同じ高さまでカードの CSS が伸ばす（220px は下限）。スマホは固定
    <ResponsiveContainer width="100%" height={pc ? "100%" : 220} minHeight={220}>
      <BarChart
        data={exhibitionLeadData}
        // 上の余白は「最速」の印と値の枠のぶん（以前は 20）
        margin={{ top: pc ? 40 : 36, right: 16, left: 0, bottom: 5 }}
      >
        {/* 横の補助線は出さない。縦軸の数字が無く（下の YAxis hide）意味を持たず、
            「最速」の印に重なっていた（PR #1193 ファン評価1周目） */}
        <XAxis
          dataKey="name"
          interval={0}
          tick={(props) => (
            <BandWrapAxisTick {...props} fontSize={pc ? 13 : 11} />
          )}
        />
        {/* 縦軸は「最も遅い艇との差」で、目盛りの数字そのものに
            意味が無いので出さない。実タイムは棒の上に出す */}
        <YAxis hide domain={[0, "dataMax + 0.02"]} />
        {/* 項目名は「展示タイム」。以前は dataKey の「lead」がそのまま出ていた（BOA-618） */}
        <Tooltip
          formatter={(value, _name, item) => [
            item?.payload?.time != null
              ? `${item.payload.time.toFixed(2)}${t("beforeInfo.secondsUnit")}`
              : "—",
            t("beforeInfo.exhibitionChartTitle"),
          ]}
        />
        {/* 棒の描画アニメーションは止める。親が再描画されるたび（選手ごとの取得が1本届くたび）に最初からやり直され、
            その間「最速」の印と値のラベルが消える（遅れて届く取得の再描画で PC の字の試験が落ちた。2026-12-17） */}
        <Bar dataKey="lead" radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {/* 数値は 13px。広い画面で棒の幅が約200pxあるのに 11px で釣り合わなかった（BOA-613） */}
          <LabelList dataKey="timeLabel" content={renderExhibitionLabel} />
          {exhibitionLeadData.map((d) => (
            <Cell
              key={d.boat}
              fill={BOAT_COLORS[d.boat]?.bg || "var(--brand-accent-primary)"}
              // 1号艇の白い棒は背景に溶けるので輪郭を付ける（BOA-613）
              // 2号艇の黒い棒もダークの背景に溶けるので同じく輪郭を付ける
              // （PR #1193 ファン評価1周目）
              stroke={
                d.boat === 1 || d.boat === 2 ? "var(--text-secondary)" : "none"
              }
              strokeWidth={d.boat === 1 || d.boat === 2 ? 1 : 0}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
