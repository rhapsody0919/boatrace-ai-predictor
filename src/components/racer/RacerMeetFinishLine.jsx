/**
 * 選手ページの「今節」の段（#3831）の中の「今節の着順」（部品の台帳 P-05、オーナー 2026-11-30）。今節の前の日までの
 * 着順を走ごとに並べ、線で結ぶ（今節の流れを読むため。オーナー決定）。縦は上が1着、横は走で左が古い。
 * 着順の無い走（F・欠場等）は線を切り、6着の下の段に記号で置く。色・判定は付けない（plan §14）。
 * 取得と差し込みは「今節」の段と1回にまとめる（別の段で遅れて差し込むと PC の並びの E2E が揺れた。#3843）。
 * 今節の走は今日の出走のカードの「今節の着順」と同じ meetFinishes で数える（RacerMeetStanding の loadStanding）
 */
import InlineFetchError from "../InlineFetchError";

const W = 300;
const H = 108;
const ROW = 15;
const TOP = 8;
const LEFT = 32;
const S = {
  title: { margin: "var(--spacing-3) 0 0", fontSize: "var(--font-size-sm)", fontWeight: 700, color: "var(--text-primary)" },
  note: { margin: "var(--spacing-1) 0 0", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
};
const yOf = (rank) => TOP + (rank - 1) * ROW;
const isRank = (f) => /^[1-6]$/.test(f);

function FinishLine({ finishes }) {
  const step = finishes.length > 1 ? (W - LEFT - 12) / (finishes.length - 1) : 0;
  const xOf = (i) => (finishes.length > 1 ? LEFT + i * step : (LEFT + W) / 2);
  // 着順の無い走で線を切る（続いた着順だけを結ぶ）
  const segments = [[]];
  finishes.forEach((f, i) => {
    if (isRank(f)) segments[segments.length - 1].push(`${xOf(i)},${yOf(Number(f))}`);
    else segments.push([]);
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ display: "block", maxWidth: "100%" }} role="img"
      aria-label={`今節の着順（左が古い） ${finishes.join(" ")}`} data-testid="racer-meet-finish-line">
      {[1, 2, 3, 4, 5, 6].map((r) => (
        <g key={r}>
          <text x="0" y={yOf(r) + 4} fontSize="11" fill="var(--text-secondary)">{r}着</text>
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
          <text key={i} x={xOf(i)} y={yOf(7) + 4} fontSize="11" textAnchor="middle" fill="var(--text-primary)">{f}</text>
        ),
      )}
    </svg>
  );
}

/** @param {{finishes: Array<string>|null|"failed", venueName: string|null}} props */
export default function RacerMeetFinishLine({ finishes, venueName }) {
  if (finishes === null) return null;
  return (
    <div data-testid="racer-meet-finishes">
      <h3 style={S.title}>今節の着順{venueName ? `（${venueName}、昨日まで）` : ""}</h3>
      {finishes === "failed" ? (
        <InlineFetchError message="今節の着順を読み込めなかった" />
      ) : (
        <>
          <FinishLine finishes={finishes} />
          <p style={S.note}>上ほど上の着。左が古い</p>
        </>
      )}
    </div>
  );
}
