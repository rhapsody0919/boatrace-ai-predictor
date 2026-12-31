import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { raceTick } from "./racerPerformanceView";

// 履歴が無いときの日次の平均（過去90日）。走ごとでないので吹き出しの飛び先が無く、今までの図のまま
export default function DailyExhibitionChart({ data, view }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          dataKey="date"
          tickFormatter={raceTick}
          tick={{ fontSize: 11 }}
        />
        <YAxis
          tick={{ fontSize: 11 }}
          domain={["auto", "auto"]}
          tickFormatter={(v) => v.toFixed(2)}
          unit="秒"
          width={56}
        />
        <Tooltip
          formatter={(value) => [`${value?.toFixed(2)}秒`, "展示タイム"]}
          labelFormatter={view.raceLabelOf}
        />
        {/* 階段線（stepAfter）だと1走ごとの値が縦線に埋もれて傾向が読めなかった（BOA-583） */}
        <Line
          type="linear"
          dataKey="avg_exhibition_time"
          name="展示タイム"
          stroke="var(--brand-accent-primary)"
          strokeWidth={1.5}
          dot={{ r: 1.5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
