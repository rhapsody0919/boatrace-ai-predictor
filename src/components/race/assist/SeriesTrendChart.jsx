/**
 * 深掘りの今節の平均着順点の下に、6艇の今節の得点率を日ごとの線で並べる（R-205、オーナー 2026-11-30 モック承認）。
 * 点は各日の終わりの時点の累積（前日まで）。開いた艇の線を太くし、右端に艇番と最後の値を置く。
 * 準優の目安は今節タブと同じ値（今日の済んだレースまで）を、艇と別の色の点線で引き、何位の値かを書く
 * （予選が締まった後・全員がまだ1走していない間は引かない）。上がった・下がったの判定や色は付けない（plan §14）。
 * 線は減点と公式の得点率一覧を入れない（日ごとに戻せない）。今節タブで順位の外の選手（賞典除外・途中帰郷）は
 * 灰色の破線と「除外」、減点のある選手は値に「＊」を付け、目安と並べて読み違えないようにする（ファン評価 P1）
 * 線の色・右端の札・押したときの出し方は推移の図の共通の形（src/components/common/TrendLegend.jsx、オーナー 12/01
 * 「凡例がわかりづらい…部品化で修正すべき」）。押す（←→ Home End Esc）とその日に縦の点線、図の下の枠に6艇の値
 */
import { trendChartHeight } from "../../../pure/trendChartHeight.js";
import { useLayoutEffect, useRef, useState } from "react";
import { useAssistMeetBoard } from "../../../hooks/useAssistMeetBoard";
import { seriesDailyRates } from "../../../pure/seriesDailyRates.js";
import { buildMeetRanking } from "../../../pure/seriesPoints.js";
import { meetBorderOf } from "../RaceMeetTabModel";
import { EndLegend, TrendPickFrame } from "../../common/TrendLegend.jsx";
import { monthDay } from "../../../utils/assistSummary";
import InlineFetchError from "../../InlineFetchError";

const BASE_W = 320;
const BASE_H = 170;
const L = 30;
const R = 72;
const T = 8;
const B = 20;
// 目安の点線は6艇のどの線の色とも違う紫（ダークの brand-accent は5号艇の線と同じ金になった。ファン評価3周目）
const BORDER_COLOR = "#8e24aa";
const TITLE = "6艇の今節の得点率（各日の終わりの時点、前日まで）";
const FAILED = "6艇の今節の点を読み込めなかった";
const NOTE_BASE = "ドリーム戦・特選は高い配点、予選の後の走は入れない（上の平均着順点は全ての走が予選の配点）";
// /my のレースボードには「上の平均着順点」が無いので、括弧書きを外した文を使う
const NOTE_MARKS_STANDALONE = "＊は事故などの減点がある選手で、線には減点を入れない。灰色の破線は賞典除外・途中帰郷で順位の外の選手";
const NOTE_BORDER_STANDALONE = "点線は準優の目安（今日の済んだレースまで）";
const NOTE_BASE_STANDALONE = "ドリーム戦・特選は高い配点、予選の後の走は入れない";
const NOTE_MARKS = "＊は事故などの減点がある選手で、線には減点を入れない。灰色の破線は賞典除外・途中帰郷で今節タブの順位の外の選手";
const NOTE_BORDER = "点線は今節タブの準優の目安（今日の済んだレースまで）";
const borderLabel = (b) => `準優の目安 ${b.slots}位 ${b.rate.toFixed(2)}`;

// 縦の幅: 値と目安が入る整数の範囲。値の幅いっぱいにせず上下に余白を取る（fan-reactions）
function rangeOf(values) {
  const lo = Math.max(0, Math.floor(Math.min(...values) - 0.5));
  const hi = Math.max(lo + 2, Math.ceil(Math.max(...values) + 0.5));
  return { lo, hi };
}

const OUT_WORDS = { awardExcluded: "賞典除外", officialWithdrawn: "途中帰郷", withdrawn: "途中帰郷" };
// k 日目の値の文字。順位の外の理由と減点の「＊」は今の状態なので、最後の日にだけ付ける（ファン評価 12/03 P3）
const valueAt = (l, k) => {
  const isLast = k === l.rates.length - 1;
  if (l.out && isLast) return OUT_WORDS[l.out] ?? "順位外";
  const v = l.rates[k];
  return v === null || v === undefined ? "—" : `${v.toFixed(2)}${l.penalty && isLast ? "＊" : ""}`;
};

// 線の色は共通の .tl-s-N（1・2・5号艇は縁で見分ける）。順位の外の選手は灰（muted）の破線。
// 開いた艇の太さは style で決める（.tl-core の既定の太さより強い）
function Lines({ lines, x, y, boat }) {
  return lines.map((l) => {
    const pts = l.rates.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean);
    const width = l.boat === boat ? 3 : 1.5;
    const d = pts.map((p) => p.join(",")).join(" ");
    return (
      <g
        key={l.boat}
        className={`tl-s tl-s-${l.out ? "muted" : l.boat}`}
        data-boat={l.boat}
        data-out={l.out ? "1" : undefined}
        strokeDasharray={l.out ? "3 3" : undefined}
      >
        {pts.length > 1 && <path className="tl-edge" d={`M${d.replaceAll(" ", "L")}`} style={{ strokeWidth: width + 1.6 }} />}
        {pts.length > 1 && <polyline className="tl-core" points={d} strokeWidth={width} style={{ strokeWidth: width }} />}
        {pts.map(([cx, cy]) => (
          <circle key={cx} className="tl-dot" cx={cx} cy={cy} r={l.boat === boat ? 3 : 2} />
        ))}
      </g>
    );
  });
}

// fit（/my の部品）: 座標の幅を箱の実際の幅にして横いっぱいに描く（文字の大きさは変えない。24rem で止めると右が空く、オーナー 12/16）。
// 高さは幅に応じて 170〜260、全幅で 360 まで（trendChartHeight）。測る前は既定の幅
function useBoxWidth(on) {
  const ref = useRef(null);
  const [w, setW] = useState(BASE_W);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return undefined;
    const fit = (px) => setW(Math.max(BASE_W, Math.floor(px)));
    fit(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => fit(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);
  return [ref, w];
}

function Chart({ days, lines, border, boat, fit }) {
  const [boxRef, boxW] = useBoxWidth(fit);
  const W = fit ? boxW : BASE_W;
  const H = fit ? trendChartHeight(W, BASE_H) : BASE_H;
  const values = lines.flatMap((l) => l.rates.filter((v) => v !== null));
  const { lo, hi } = rangeOf(border === null ? values : [...values, border.rate]);
  const x = (i) => L + (i * (W - L - R)) / (days.length - 1);
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const step = hi - lo > 6 ? 2 : 1;
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const xs = days.map((_, i) => x(i));
  const last = days.length - 1;
  const ends = lines
    .filter((l) => l.rates[last] !== null && l.rates[last] !== undefined)
    .map((l) => ({ boat: l.boat, px: x(last), y: y(l.rates[last]), value: valueAt(l, last) }));
  const rowOf = (k) => ({
    label: `${monthDay(days[k])} までの得点率`,
    items: lines.map((l) => ({ boat: l.boat, value: valueAt(l, k) })),
  });
  const plot = (pickI) => (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }} role="img" aria-label={TITLE} data-testid="ta-series-trend">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="tl-grid" />
          <text x={L - 4} y={y(v) + 4} textAnchor="end" className="tl-tick">{v.toFixed(1)}</text>
        </g>
      ))}
      {days.map((d, i) => (
        <text key={d} x={x(i)} y={H - 5} textAnchor="middle" className="tl-tick">{monthDay(d)}</text>
      ))}
      {border !== null && (
        <line x1={L} x2={W - R} y1={y(border.rate)} y2={y(border.rate)} stroke={BORDER_COLOR} strokeWidth="1.5" strokeDasharray="5 4" />
      )}
      <Lines lines={lines} x={x} y={y} boat={boat} />
      {/* 目安の文字は線の後に描き、地の色で縁取って線に潰されないようにする */}
      {border !== null && (
        <text data-testid="ta-series-border" className="tl-border-label" x={W - R} y={y(border.rate) - 4} fontSize="11" textAnchor="end" fill={BORDER_COLOR}
          stroke="var(--surface-card)" strokeWidth="3" paintOrder="stroke">{borderLabel(border)}</text>
      )}
      {pickI != null && <line x1={xs[pickI]} x2={xs[pickI]} y1={T} y2={H - B} className="tl-pick-line" />}
      {/* 右端は最後の日の値。押している間は薄くし、押した日の値は下の枠で読む */}
      <g opacity={pickI != null ? 0.35 : 1}>
        <EndLegend items={ends} x0={W - R + 14} top={T} bottom={H - B - 4} gap={fit ? 20 : 14} />
      </g>
    </svg>
  );
  return (
    <div ref={boxRef} className={fit ? "mrt--fit" : undefined} style={fit ? undefined : { maxWidth: "24rem" }}>
      <TrendPickFrame xs={xs} width={W} resetKey={days.join()} ariaLabel={TITLE} rowOf={rowOf}>
        {plot}
      </TrendPickFrame>
    </div>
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

export default function SeriesTrendChart({ raceId, boat, standalone = false }) {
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
      <Chart days={days} lines={lines} border={border} boat={boat} fit={standalone} />
      <p className="ta-note">{standalone ? NOTE_BASE_STANDALONE : NOTE_BASE}</p>
      {marked && <p className="ta-note">{standalone ? NOTE_MARKS_STANDALONE : NOTE_MARKS}</p>}
      {border !== null && <p className="ta-note">{standalone ? NOTE_BORDER_STANDALONE : NOTE_BORDER}</p>}
    </dd>
  );
}
