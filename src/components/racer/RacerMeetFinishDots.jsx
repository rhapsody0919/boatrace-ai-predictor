/**
 * 選手ページの「今日の出走」の今節の着順を、走ごとの点で並べる（部品の台帳 P-05、オーナー 2026-11-30）。
 * 左が古い。着順は走ごとに独立なので点を線で結ばない。上がった・下がったの色・判定は付けない（plan §14）。
 * 着順の無い走（F・欠場等）は6着の下の段に記号で置く。値の文字（「3 1 2」）は上のセルが持つ
 * 1PR 5ファイルの線に収めるため CSS ファイルを足さず、色は design-tokens の変数で書く
 */
const ROW = 10;
const TOP = 6;
const LEFT = 26;
const WIDTH = 300;

const yOf = (rank) => TOP + (rank - 1) * ROW;

export default function RacerMeetFinishDots({ finishes }) {
  if (!Array.isArray(finishes) || finishes.length === 0) return null;
  const hasMark = finishes.some((f) => !/^[1-6]$/.test(f));
  const height = TOP + (hasMark ? 6 : 5) * ROW + TOP;
  const step = finishes.length > 1 ? (WIDTH - LEFT - 10) / (finishes.length - 1) : 0;
  const xOf = (i) => (finishes.length > 1 ? LEFT + i * step : (LEFT + WIDTH) / 2);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      width="100%"
      style={{ display: "block", maxWidth: "20rem" }}
      role="img"
      aria-label={`今節の着順（左が古い） ${finishes.join(" ")}`}
      data-testid="racer-today-meet-dots"
    >
      {[1, 6].map((r) => (
        <text key={r} x="0" y={yOf(r) + 3.5} fontSize="9" fill="var(--text-secondary)">
          {r}着
        </text>
      ))}
      {[1, 2, 3, 4, 5, 6].map((r) => (
        <line key={r} x1={LEFT - 4} x2={WIDTH - 4} y1={yOf(r)} y2={yOf(r)} stroke="var(--border-hairline)" />
      ))}
      {finishes.map((f, i) =>
        /^[1-6]$/.test(f) ? (
          <circle key={i} cx={xOf(i)} cy={yOf(Number(f))} r="4" fill="var(--text-primary)" data-rank={f} />
        ) : (
          <text key={i} x={xOf(i)} y={yOf(7) + 3.5} fontSize="9" textAnchor="middle" fill="var(--text-primary)">
            {f}
          </text>
        ),
      )}
    </svg>
  );
}
