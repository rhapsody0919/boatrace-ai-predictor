/**
 * 選手ページの「今節」の段（#3831）の中の「今節の着順」（部品の台帳 P-05、オーナー 2026-11-30）。今節の前の日までの
 * 着順を走ごとに並べ、線で結ぶ（今節の流れを読むため。オーナー決定）。縦は上が1着、横は走で左が古い。
 * 着順の無い走（F・欠場等）は線を切り、6着の下の段に記号で置く。色・判定は付けない（plan §14）。
 * 今日の結果の出た走も入れ、横軸の下に走ごとの R と日（同じ日の走の真ん中）を書く（ファン評価の P2、2026-11-30）。
 * 取得と差し込みは「今節」の段と1回にまとめる（別の段で遅れて差し込むと PC の並びの E2E が揺れた。#3843）。
 * 前の日までの走は今日の出走のカードの「今節の着順」と同じ meetFinishRuns で選ぶ（RacerMeetStanding の loadStanding）
 */
import InlineFetchError from "../InlineFetchError";
import { useBoxWidth } from "../../hooks/useBoxWidth.js";

// 座標の幅 W は枠の幅（useBoxWidth）。字は画面の上でスマホ 11px・PC 13px
const W0 = 300;
const H = 140;
const ROW = 15;
const TOP = 8;
const LEFT = 32;
const S = {
  title: { margin: "var(--spacing-3) 0 0", fontSize: "var(--font-size-sm)", fontWeight: 700, color: "var(--text-primary)" },
  note: { margin: "var(--spacing-1) 0 0", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
};
const yOf = (rank) => TOP + (rank - 1) * ROW;
const isRank = (f) => /^[1-6]$/.test(f);

// 同じ日の走をまとめ、日の札を置く x（その日の最初と最後の走の真ん中）を返す
function dayGroups(runs, xOf) {
  const groups = [];
  runs.forEach((r, i) => {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.to = i;
    else groups.push({ date: r.date, from: i, to: i });
  });
  return groups.map((g) => ({ ...g, x: (xOf(g.from) + xOf(g.to)) / 2, label: `${Number(g.date.slice(8, 10))}日` }));
}

function Axis({ runs, xOf, fs }) {
  const y = yOf(7) + ROW + 2;
  return (
    <g fontSize={fs} fill="var(--text-secondary)" textAnchor="middle" data-testid="racer-meet-finish-axis">
      {runs.map((r, i) => <text key={i} x={xOf(i)} y={y} data-axis="race">{r.raceNo}R</text>)}
      {dayGroups(runs, xOf).map((g) => <text key={g.date} x={g.x} y={y + ROW} data-axis="day">{g.label}</text>)}
    </g>
  );
}

function FinishLine({ runs }) {
  const [ref, W, fs] = useBoxWidth(W0);
  const finishes = runs.map((r) => r.finish);
  // 右端の日の札（13px で「25日」約 40px）が図の外へ出ないよう、右に 22 の余白を取る
  const step = finishes.length > 1 ? (W - LEFT - 22) / (finishes.length - 1) : 0;
  const xOf = (i) => (finishes.length > 1 ? LEFT + i * step : (LEFT + W) / 2);
  // 着順の無い走で線を切る（続いた着順だけを結ぶ）
  const segments = [[]];
  finishes.forEach((f, i) => {
    if (isRank(f)) segments[segments.length - 1].push(`${xOf(i)},${yOf(Number(f))}`);
    else segments.push([]);
  });
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%", height: "auto" }} role="img"
      aria-label={`今節の着順（左が古い） ${finishes.join(" ")}`} data-testid="racer-meet-finish-line">
      {[1, 2, 3, 4, 5, 6].map((r) => (
        <g key={r}>
          <text x="0" y={yOf(r) + 4} fontSize={fs} fill="var(--text-secondary)">{r}着</text>
          <line x1={LEFT - 4} x2={W - 4} y1={yOf(r)} y2={yOf(r)} stroke="var(--border-hairline)" />
        </g>
      ))}
      {segments.filter((s) => s.length > 1).map((s, k) => (
        <polyline key={k} fill="none" stroke="var(--text-primary)" strokeWidth="2" points={s.join(" ")} />
      ))}
      {finishes.map((f, i) =>
        isRank(f) ? (
          <circle key={i} cx={xOf(i)} cy={yOf(Number(f))} r="4" fill="var(--text-primary)" data-rank={f} />
        ) : (
          <text key={i} x={xOf(i)} y={yOf(7) + 4} fontSize={fs} textAnchor="middle" fill="var(--text-primary)">{f}</text>
        ),
      )}
      <Axis runs={runs} xOf={xOf} fs={fs} />
    </svg>
  );
}

/**
 * 欄ごとの取り直し中の表示。失敗の表示を見えないまま置いて同じ高さを保つ（押すたびに下が動かない）
 * @param {{what: "順位"|"着順", onRetry: () => void}} props
 */
export function RacerMeetRefetching({ what, onRetry }) {
  return (
    <div style={{ position: "relative" }} aria-busy="true">
      <div style={{ visibility: "hidden" }}>
        <InlineFetchError message={`今節の${what}を読み込めませんでした。`} onRetry={onRetry} />
      </div>
      <p style={{ ...S.note, position: "absolute", top: 0, left: 0 }}>今節の{what}を読み込み中…</p>
    </div>
  );
}

/** @param {{finishes: Array<{date:string, raceNo:number, finish:string}>|null|"failed"|"loading", venueName: string|null}} props */
export default function RacerMeetFinishLine({ finishes, venueName, onRetry }) {
  if (finishes === null) return null;
  return (
    <div data-testid="racer-meet-finishes">
      <h3 style={S.title}>今節の着順{venueName ? `（${venueName}、結果の出た走まで）` : ""}</h3>
      {finishes === "loading" ? (
        <div data-testid="racer-meet-finishes-loading">
          <RacerMeetRefetching what="着順" onRetry={onRetry} />
        </div>
      ) : finishes === "failed" ? (
        <InlineFetchError message="今節の着順を読み込めませんでした。" onRetry={onRetry} />
      ) : (
        <>
          <FinishLine runs={finishes} />
          <p style={S.note}>上ほど上の着。左が古い。6着の下は着の無い走（F 等）、いちばん下はレース番号と日</p>
        </>
      )}
    </div>
  );
}
