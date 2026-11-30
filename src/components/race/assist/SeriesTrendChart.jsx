/**
 * 深掘りの今節の平均着順点の下に、6艇の今節の得点率を日ごとの線で並べる（R-205、オーナー 2026-11-30 モック承認）。
 * 点は日の終わりの時点の累積（前日まで）。開いた艇の線を太くする。準優の目安は今節タブと同じ値を
 * 1本の点線で引き、何位の値で、今の時点の値だと書く（予選が締まった後・全員がまだ1走していない間は引かない）。
 * 上がった・下がったの判定や色は付けない（plan §14）。線の色は艇の線の色（BOAT_LINE_COLORS）
 */
import { useAssistMeetBoard } from "../../../hooks/useAssistMeetBoard";
import { seriesDailyRates } from "../../../pure/seriesDailyRates.js";
import { meetBorderOf } from "../RaceMeetTabModel";
import { BOAT_LINE_COLORS } from "../../../utils/colors";
import { monthDay } from "../../../utils/assistSummary";
import InlineFetchError from "../../InlineFetchError";

const W = 320;
const H = 170;
const L = 30;
const R = 58;
const T = 8;
const B = 20;
const TITLE = "6艇の今節の得点率（各日の終わりの時点、前日まで）";
// 上の「平均着順点」は全ての走を予選の配点で数える。線は種別ごとの配点で、予選の終わりで止める。
// 減点と公式の得点率一覧は日ごとに戻せないので入れない（今節タブ・目安は入れる）。違いをそのまま断る
const NOTE =
  "準優の目安と比べるのはこの線。ドリーム戦・特選は高い配点で、予選の後の走は入れない。事故などの減点は入れないので、減点のある選手は今節タブの得点率より高く出る。上の平均着順点は全ての走が予選の配点なので、値が違うことがある";
const FAILED = "6艇の今節の点を読み込めなかった";
const borderLabel = (b) => `準優の目安 ${b.slots}位 ${b.rate.toFixed(2)}（今の時点）`;

// 縦の幅: 値と目安が入る整数の範囲（2点以上の幅）
function rangeOf(values) {
  // 値の幅いっぱいにせず上下に余白を取る（小さな上下が「落ちた」と読まれる。fan-reactions）
  let lo = Math.max(0, Math.floor(Math.min(...values) - 0.5));
  let hi = Math.ceil(Math.max(...values) + 0.5);
  if (hi - lo < 2) hi = lo + 2;
  return { lo, hi };
}

// 右端の艇番が重ならないよう、上から順に10px以上あける
function spreadLabels(items) {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  sorted.forEach((it, i) => {
    if (i > 0 && it.y - sorted[i - 1].y < 12) it.y = sorted[i - 1].y + 12;
  });
  return sorted;
}

function Chart({ days, lines, border, boat }) {
  const values = lines.flatMap((l) => l.rates.filter((v) => v !== null));
  const { lo, hi } = rangeOf(border === null ? values : [...values, border.rate]);
  const x = (i) => (days.length > 1 ? L + (i * (W - L - R)) / (days.length - 1) : (L + W - R) / 2);
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const step = hi - lo > 6 ? 2 : 1;
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const ends = spreadLabels(
    lines
      .filter((l) => l.rates[l.rates.length - 1] !== null)
      .map((l) => ({ boat: l.boat, v: l.rates[l.rates.length - 1], y: y(l.rates[l.rates.length - 1]) })),
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", maxWidth: "24rem" }} role="img" aria-label={TITLE} data-testid="ta-series-trend">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border-hairline)" />
          <text x={L - 4} y={y(v) + 4} fontSize="11" textAnchor="end" fill="var(--text-secondary)">{v.toFixed(1)}</text>
        </g>
      ))}
      {days.map((d, i) => (
        <text key={d} x={x(i)} y={H - 5} fontSize="11" textAnchor="middle" fill="var(--text-secondary)">{monthDay(d)}</text>
      ))}
      {border !== null && (
        <g data-testid="ta-series-border">
          <line x1={L} x2={W - R} y1={y(border.rate)} y2={y(border.rate)} stroke="var(--text-secondary)" strokeDasharray="5 4" />
          <text x={W - R} y={y(border.rate) - 4} fontSize="11" textAnchor="end" fill="var(--text-secondary)">{borderLabel(border)}</text>
        </g>
      )}
      {lines.map((l) => {
        const pts = l.rates.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean);
        const color = BOAT_LINE_COLORS[l.boat];
        return (
          <g key={l.boat} data-boat={l.boat}>
            {pts.length > 1 && (
              <polyline fill="none" stroke={color} strokeWidth={l.boat === boat ? 3 : 1.5} points={pts.map((p) => p.join(",")).join(" ")} />
            )}
            {pts.map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r={l.boat === boat ? 3 : 2} fill={color} />
            ))}
          </g>
        );
      })}
      {ends.map((e) => (
        <text key={e.boat} x={W - R + 6} y={e.y + 4} fontSize="11" fontWeight="700" fill={BOAT_LINE_COLORS[e.boat]}>
          {e.boat} <tspan fontWeight="400">{e.v.toFixed(2)}</tspan>
        </text>
      ))}
    </svg>
  );
}

export default function SeriesTrendChart({ raceId, boat }) {
  const { board, players } = useAssistMeetBoard(raceId, true);
  if (board.status === "error")
    return (
      <dd style={{ gridColumn: "1 / -1" }}>
        <InlineFetchError message={FAILED} onRetry={board.retry} />
      </dd>
    );
  if (board.status !== "ready" || players.length === 0) return null;
  const { days, byRacer } = seriesDailyRates(board.data, players.map((p) => p.racerId), raceId.slice(0, 10));
  const lines = players.map((p) => ({ boat: p.boat, rates: byRacer.get(p.racerId) ?? [] }));
  if (days.length === 0 || !lines.some((l) => l.rates.some((v) => v !== null))) return null;
  return (
    <dd className="ta-series-trend" style={{ gridColumn: "1 / -1" }}>
      <p className="ta-note">{TITLE}</p>
      <Chart days={days} lines={lines} border={meetBorderOf(board.data, raceId)} boat={boat} />
      <p className="ta-note">{NOTE}</p>
    </dd>
  );
}
