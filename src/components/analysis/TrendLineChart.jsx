/**
 * TrendLineChart - ドリルダウン用の推移折れ線グラフ（BOA-280）
 * MotorConditionChart/ExhibitionTimeTrendChart/RacerFormChart/StPredictabilityChart
 * で完全に同一だったrechartsのJSX骨格を切り出したもの。表示する系列（1本〜2本）は
 * seriesで渡す。
 */
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

function TrendLineChart({
  data,
  series,
  yAxisLabel,
  yAxisDomain,
  tooltipFormatter,
  yTickDecimals,
  slantXLabels = false,
  yTicks,
  yReversed = false,
  // 横軸の間引き（既定は recharts の preserveEnd）・左の余白・吹き出しの見出しの書き方（使用履歴、2026-11-30 の審査）
  xInterval = undefined,
  xPaddingLeft = 12,
  tooltipLabelFormatter = undefined,
}) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart
        data={data}
        margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
      >
        <CartesianGrid strokeDasharray="3 3" />
        {/* slantXLabels: 横軸が選手名のように長いとき、375pxで重なった目盛りが
            間引かれて一部しか出ない（BOA-557）。斜めにして全部出す */}
        <XAxis
          dataKey="date"
          // 縦軸のいちばん下の目盛りと横軸の最初の日付が左下の角で接していた（BOA-711）
          padding={{ left: xPaddingLeft }}
          interval={xInterval}
          {...(slantXLabels
            ? { angle: -35, textAnchor: "end", height: 60, interval: 0 }
            : {})}
        />
        <YAxis
          // 回転したラベルを縦方向の中央に置く。既定（start 揃え）だと長いラベルが
          // 375px で上に切れる（「2連率・3連率 (%」。BOA-549）
          label={{
            value: yAxisLabel,
            angle: -90,
            position: "insideLeft",
            style: { textAnchor: "middle" },
          }}
          domain={yAxisDomain}
          // 小さいほど良い値（展示タイム）で「上ほど良い」にそろえたいとき
          // （race-detail-ui-unify FR-5。今節タブのスパークラインと同じ向き）
          reversed={yReversed}
          // 目盛りを明示したいとき（展示タイムの0.2秒刻み、BOA-557）
          ticks={yTicks}
          // 目盛りを渡したときは全部出す。既定（preserveEnd）だと、縦軸を反転したとき
          // 上端（速い側）の数字が消えた（PR #1193 ファン評価1周目）
          interval={yTicks ? 0 : undefined}
          // dataMin/dataMaxを使う可変domain（例: "dataMin - 0.1"）はJSの
          // 浮動小数点演算により目盛りが6.989999999999999のような値になることが
          // あるため、表示だけ丸める（domain自体の計算には影響しない）
          // yTickDecimals を渡すと桁数をそろえる（展示タイムで 6.9 と 6.99 が並ばない
          // ように。BOA-549）
          tickFormatter={(value) =>
            yTickDecimals === undefined
              ? Number(value.toFixed(2)).toString()
              : value.toFixed(yTickDecimals)
          }
        />
        {/* 既定は白地で、ダークモードでは見出し（日付・選手名）が白字のまま
            読めなかった（BOA-557 ファン評価）。配色をテーマの色にそろえる */}
        <Tooltip
          formatter={tooltipFormatter}
          labelFormatter={tooltipLabelFormatter}
          contentStyle={{
            background: "var(--surface-card)",
            borderColor: "var(--border-hairline)",
            color: "var(--text-primary)",
          }}
          labelStyle={{ color: "var(--text-primary)" }}
        />
        <Legend />
        {series.map((s) => (
          <Line
            key={s.dataKey}
            type={s.type || "monotone"}
            dataKey={s.dataKey}
            name={s.name}
            stroke={s.stroke}
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export default TrendLineChart;
