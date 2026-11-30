/**
 * 選手ページの「今節の着順」の段（部品の台帳 P-05、オーナー 2026-11-30）。今日走る選手だけ、今節の前の日までの
 * 着順を走ごとに並べ、線で結ぶ（今節の流れを読むため。オーナー決定）。縦は上が1着、横は走で左が古い。
 * 着順の無い走（F・欠場等）は線を切り、6着の下の段に記号で置く。色・判定は付けない（plan §14）。
 * 遅れて届くので、プロフィールの2列より下（「今節」の段の下）に置き、今日の走が分かった時点で枠の高さを取る
 * （届いたときに上や下の並びを動かさない。#3831・#3843 の E2E）。今節の走は今日の出走のカードの「今節の着順」と
 * 同じ meetFinishes で数える。1PR 5ファイルの線に収めるため CSS ファイルを足さず、色は design-tokens の変数で書く
 */
import { useEffect, useState } from "react";
import { getRacerTodayRuns } from "../../services/racerQueries6.js";
import { getRacerRaceHistory } from "../../services/racerQueries2.js";
import { aggregateRacerVenueBoatStats } from "../../utils/racerVenueBoatStats.js";
import { pickContextRun, meetFinishes } from "../../pure/racerTodayContext.js";
import { getTodayJST } from "../../utils/dateUtils";
import InlineFetchError from "../InlineFetchError";

const W = 300;
const H = 96;
const ROW = 12;
const TOP = 8;
const LEFT = 32;
const S = {
  section: { margin: "var(--spacing-3) 0 0", padding: "var(--spacing-2) var(--spacing-3)", minHeight: `${H + 56}px`,
    background: "var(--surface-card)", border: "1px solid var(--border-hairline)", borderRadius: "var(--radius-lg)" },
  title: { margin: 0, fontSize: "var(--font-size-sm)", fontWeight: 700, color: "var(--text-primary)" },
  note: { margin: "var(--spacing-1) 0 0", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
};
const yOf = (rank) => TOP + (rank - 1) * ROW;
const isRank = (f) => /^[1-6]$/.test(f);

// 今日の走 → 今節の前の日までの着順。2日目以降の節だけ枠を取る（初日は前の走が無い）
async function loadMeet(racerId, onFrame) {
  const runs = await getRacerTodayRuns(racerId, getTodayJST());
  const run = pickContextRun(runs);
  if (!run || !(run.seriesDay > 1)) return null;
  onFrame(run);
  const history = await getRacerRaceHistory(racerId);
  const venueStats = aggregateRacerVenueBoatStats(history, Number(run.raceId.slice(11, 13)), null, null, null);
  return { run, finishes: meetFinishes(venueStats?.matchedRaces, run.raceId.slice(0, 10)) };
}

function useMeetFinishes(racerId) {
  const [load, setLoad] = useState({ racerId: null });
  useEffect(() => {
    let cancelled = false;
    const set = (v) => !cancelled && setLoad({ racerId, ...v });
    loadMeet(racerId, (run) => set({ run }))
      .then((data) => set(data ?? {}))
      .catch((err) => {
        console.error("今節の着順の取得エラー:", err?.message ?? String(err));
        set({ failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId]);
  return load.racerId === racerId ? load : {};
}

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

export default function RacerMeetFinishLine({ racerId }) {
  const { run, finishes, failed } = useMeetFinishes(racerId);
  if (!run && !failed) return null;
  return (
    <section style={S.section} data-testid="racer-meet-finishes" aria-label="今節の着順">
      <h2 style={S.title}>今節の着順{run ? `（${run.venueName}、昨日まで）` : ""}</h2>
      {failed ? (
        <InlineFetchError message="今節の着順を読み込めなかった" />
      ) : finishes ? (
        <>
          <FinishLine finishes={finishes} />
          <p style={S.note}>上ほど上の着。左が古い</p>
        </>
      ) : finishes === null ? (
        <p style={S.note}>今節の前の日の走が見つからない</p>
      ) : null}
    </section>
  );
}
