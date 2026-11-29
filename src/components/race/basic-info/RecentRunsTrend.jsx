/**
 * 開いた1艇の直近10走（R-11）を、共通の推移の図の1本の線で描く。縦は本番の ST、点の中に着順、
 * F・L・欠場等は上の帯に公式の記号。横は走の順（古い→新しい）で目盛りは日付。点を押すとそのレースへ。
 * 事実（着順・ST の実際の値）だけで、率や判定は出さない（オーナー 2026-11-29）。下の表はそのまま残す
 */
import { useTranslation } from "react-i18next";
import { trendScaleOf } from "../../../pure/trendMetricScale.js";
import TrendChart from "./TrendChart";
import "./TrendChart.css";

const KEY = "recent";

function markOf(t, r) {
  if (r.finishRank != null) return String(r.finishRank);
  if (r.absent) return t("basicInfo.finishAbsent");
  return r.finishMark ?? null;
}

// rows は古い順
function pointsOf(t, rows) {
  const n = rows.length;
  return rows.map((r, i) => {
    const st = r.isFlying ? null : (r.startTiming ?? null);
    const mark = markOf(t, r);
    return {
      raceId: r.raceId,
      date: r.date,
      value: st,
      mark,
      flag: st == null ? (r.isFlying ? "F" : mark) : null,
      xr: n > 1 ? i / (n - 1) : 1,
      gapDays: null,
      run: { ...r, finishMark: r.finishMark ?? null },
    };
  });
}

const tickOf = (p) =>
  `${Number(p.date.slice(5, 7))}/${Number(p.date.slice(8, 10))}`;

export default function RecentRunsTrend({ rows }) {
  const { t } = useTranslation();
  const points = pointsOf(t, rows);
  if (points.every((p) => p.value == null)) return null;
  const last = points.length - 1;
  const ticks = [0, Math.round(last / 2), last]
    .filter((i, k, a) => a.indexOf(i) === k)
    .map((i) => ({ xr: points[i].xr, label: tickOf(points[i]) }));
  return (
    <div className="rbit-recent-trend">
      <TrendChart
        seriesByBoat={new Map([[KEY, points]])}
        metric="st"
        scale={trendScaleOf("recentRunSt")}
        selected={KEY}
        label={t("basicInfo.recentTrendLabel")}
        lineClass="rbit-recent-series"
        xTicks={ticks}
      />
    </div>
  );
}
