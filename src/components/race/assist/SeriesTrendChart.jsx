/**
 * 深掘りの今節の平均着順点の下に、6艇の今節の得点率を日ごとの線で並べる（R-205、オーナー 2026-11-30 モック承認）。
 * 点は各日の終わりの時点の累積（前日まで）。開いた艇の線を太くし、右端に艇番と最後の値を置く。
 * 準優の目安は今節タブと同じ値（今日の済んだレースまで）を、艇と別の色の点線で引き、何位の値かを書く
 * （予選が締まった後・全員がまだ1走していない間は引かない）。上がった・下がったの判定や色は付けない（plan §14）。
 * 線は減点と公式の得点率一覧を入れない（日ごとに戻せない）。今節タブで順位の外の選手（賞典除外・途中帰郷）は
 * 灰色の破線と「除外」、減点のある選手は値に「＊」を付け、目安と並べて読み違えないようにする（ファン評価 P1）
 */
import { useAssistMeetBoard } from "../../../hooks/useAssistMeetBoard";
import { seriesDailyRates } from "../../../pure/seriesDailyRates.js";
import { buildMeetRanking } from "../../../pure/seriesPoints.js";
import { meetBorderOf } from "../RaceMeetTabModel";
import { BOAT_LINE_COLORS } from "../../../utils/colors";
import { monthDay } from "../../../utils/assistSummary";
import InlineFetchError from "../../InlineFetchError";

const W = 320;
const H = 170;
const L = 30;
const R = 72;
const T = 8;
const B = 20;
// 順位の外の選手は艇の色を使わず、本文の2番目の色を薄くした破線（意味トークンに3番目の文字色が無い）
const OUT_COLOR = "var(--text-secondary)";
const OUT_OPACITY = 0.5;
// 目安の点線は6艇のどの線の色とも違う紫（ダークの brand-accent は5号艇の線と同じ金になった。ファン評価3周目）
const BORDER_COLOR = "#8e24aa";
const TITLE = "6艇の今節の得点率（各日の終わりの時点、前日まで）";
const FAILED = "6艇の今節の点を読み込めなかった";
const NOTE_BASE = "ドリーム戦・特選は高い配点、予選の後の走は入れない（上の平均着順点は全ての走が予選の配点）";
const NOTE_MARKS = "＊は事故などの減点がある選手で、線には減点を入れない。灰色の破線は賞典除外・途中帰郷で今節タブの順位の外の選手";
const NOTE_BORDER = "点線は今節タブの準優の目安（今日の済んだレースまで）";
const borderLabel = (b) => `準優の目安 ${b.slots}位 ${b.rate.toFixed(2)}`;

// 縦の幅: 値と目安が入る整数の範囲。値の幅いっぱいにせず上下に余白を取る（fan-reactions）
function rangeOf(values) {
  const lo = Math.max(0, Math.floor(Math.min(...values) - 0.5));
  const hi = Math.max(lo + 2, Math.ceil(Math.max(...values) + 0.5));
  return { lo, hi };
}

// 右端の艇番が重ならないよう、上から順に12px以上あける。下端（日付の行の上）を越えたら下から上へ押し返す
function spreadLabels(items, bottom) {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  sorted.forEach((it, i) => {
    if (i > 0 && it.y - sorted[i - 1].y < 12) it.y = sorted[i - 1].y + 12;
  });
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const limit = i === sorted.length - 1 ? bottom : sorted[i + 1].y - 12;
    if (sorted[i].y > limit) sorted[i].y = limit;
  }
  return sorted;
}

const OUT_WORDS = { awardExcluded: "賞典除外", officialWithdrawn: "途中帰郷", withdrawn: "途中帰郷" };
const endText = (l) =>
  l.out ? (OUT_WORDS[l.out] ?? "順位外") : `${l.rates[l.rates.length - 1].toFixed(2)}${l.penalty ? "＊" : ""}`;

function Lines({ lines, x, y, boat }) {
  return lines.map((l) => {
    const pts = l.rates.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean);
    const color = l.out ? OUT_COLOR : BOAT_LINE_COLORS[l.boat];
    const width = l.boat === boat ? 3 : 1.5;
    return (
      <g key={l.boat} data-boat={l.boat} data-out={l.out ? "1" : undefined} opacity={l.out ? OUT_OPACITY : undefined}>
        {pts.length > 1 && (
          <polyline fill="none" stroke={color} strokeWidth={width} strokeDasharray={l.out ? "3 3" : undefined} points={pts.map((p) => p.join(",")).join(" ")} />
        )}
        {pts.map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r={l.boat === boat ? 3 : 2} fill={color} />
        ))}
      </g>
    );
  });
}

function Chart({ days, lines, border, boat }) {
  const values = lines.flatMap((l) => l.rates.filter((v) => v !== null));
  const { lo, hi } = rangeOf(border === null ? values : [...values, border.rate]);
  const x = (i) => L + (i * (W - L - R)) / (days.length - 1);
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const step = hi - lo > 6 ? 2 : 1;
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const ends = spreadLabels(
    lines.filter((l) => l.rates[l.rates.length - 1] !== null).map((l) => ({ l, y: y(l.rates[l.rates.length - 1]) })),
    H - B - 4,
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
        <line x1={L} x2={W - R} y1={y(border.rate)} y2={y(border.rate)} stroke={BORDER_COLOR} strokeWidth="1.5" strokeDasharray="5 4" />
      )}
      <Lines lines={lines} x={x} y={y} boat={boat} />
      {/* 目安の文字は線の後に描き、地の色で縁取って線に潰されないようにする */}
      {border !== null && (
        <text data-testid="ta-series-border" x={W - R} y={y(border.rate) - 4} fontSize="11" textAnchor="end" fill={BORDER_COLOR}
          stroke="var(--surface-card)" strokeWidth="3" paintOrder="stroke">{borderLabel(border)}</text>
      )}
      {ends.map(({ l, y: ly }) => (
        <text key={l.boat} x={W - R + 6} y={ly + 4} fontSize="11" fontWeight="700" fill={l.out ? OUT_COLOR : BOAT_LINE_COLORS[l.boat]} opacity={l.out ? OUT_OPACITY + 0.3 : undefined}>
          {l.boat} <tspan fontWeight="400">{endText(l)}</tspan>
        </text>
      ))}
    </svg>
  );
}

// 6艇の線。今節タブで順位の外の選手と、前夜の減点がある選手に印を付ける
function linesOf(board, players, raceId) {
  const { days, byRacer } = seriesDailyRates(board, players.map((p) => p.racerId), raceId.slice(0, 10));
  // 順位の外の選手と、その理由（賞典除外・途中帰郷）
  const out = new Map(
    buildMeetRanking(board)
      .filter((r) => r.rank === null)
      .map((r) => [r.racerId, r.excludedReason ?? "withdrawn"]),
  );
  const penalty = board?.officialPenaltyByRacer ?? {};
  const lines = players.map((p) => ({
    boat: p.boat,
    rates: byRacer.get(p.racerId) ?? [],
    out: out.get(p.racerId) ?? null,
    penalty: (penalty[p.racerId] ?? 0) > 0,
  }));
  return { days, lines };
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
  const { days, lines } = linesOf(board.data, players, raceId);
  // 1日分だけでは線にならない（点が縦に並ぶだけ）ので出さない
  if (days.length < 2 || !lines.some((l) => l.rates.some((v) => v !== null))) return null;
  const border = meetBorderOf(board.data, raceId);
  const marked = lines.some((l) => l.out || l.penalty);
  return (
    <dd className="ta-series-trend" style={{ gridColumn: "1 / -1" }}>
      <p className="ta-note">{TITLE}</p>
      <Chart days={days} lines={lines} border={border} boat={boat} />
      <p className="ta-note">{NOTE_BASE}</p>
      {marked && <p className="ta-note">{NOTE_MARKS}</p>}
      {border !== null && <p className="ta-note">{NOTE_BORDER}</p>}
    </dd>
  );
}
