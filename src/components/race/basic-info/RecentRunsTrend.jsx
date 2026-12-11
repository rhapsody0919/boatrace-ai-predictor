/**
 * 開いた1艇の直近10走（R-11）を、共通の推移の図の1本の線で描く。縦は本番の ST、点の中に着順、
 * F・L・欠場等は上の帯に公式の記号。線と点の縁は今の艇番の色（6艇の図と同じ）。横は走の順（古い→新しい）で目盛りは日付。点を押すとそのレースへ。
 * 事実（着順・ST の実際の値）だけで、率や判定は出さない（オーナー 2026-11-29）。下の表はそのまま残す
 */
import { useTranslation } from "react-i18next";
import { trendScaleOf } from "../../../pure/trendMetricScale.js";
import TrendChart from "./TrendChart";
import "./TrendChart.css";

function markOf(t, r) {
  // 数のまま返す（1着の点を太字にする印 is-win は数の 1 で判定）
  if (r.finishRank != null) return r.finishRank;
  if (r.absent) return t("basicInfo.finishAbsent");
  return r.finishMark ?? null;
}

// 今節の6艇の推移（meetDaySt）と同じ縦・帯。開いた1艇だけなので艇番の札は出さない（右端の札の値と点の中の着順で足りる）。
// 5ファイルの線に収めるため尺度の表（src/pure/trendMetricScale.js）に行を足さず、ここで上書きする
// 吹き出しはその走の ST に6艇の中の順位を添える（比べる相手、plan.md §14）。選手ページの ST の推移（racerRunSt）と同じ
// 「◯着 ST .07（6艇中2番目）」の1行にし、値の行は出さない（順位が着順の後ろに付くと着順の順位に読める）
const SCALE = Object.freeze({
  ...trendScaleOf("meetDaySt"),
  noBadge: true,
  tipValue: false,
  tipSt: true,
  tipStRank: true,
});
// 左端の点が縦の目盛りの字にかからないよう、横の位置を少し右から始める
const LEFT_INSET = 0.06;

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
      xr: n > 1 ? LEFT_INSET + ((1 - LEFT_INSET) * i) / (n - 1) : 1,
      gapDays: null,
      run: {
        ...r,
        finishMark: r.finishMark ?? null,
        stRank: r.startTimingRank ?? null,
      },
    };
  });
}

const tickOf = (p) =>
  `${Number(p.date.slice(5, 7))}/${Number(p.date.slice(8, 10))}`;

export default function RecentRunsTrend({ rows, boat }) {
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
        seriesByBoat={new Map([[boat, points]])}
        metric="st"
        scale={SCALE}
        selected={boat}
        label={t("basicInfo.recentTrendLabel")}
        xTicks={ticks}
      />
    </div>
  );
}
