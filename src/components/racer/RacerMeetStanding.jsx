// 選手ページの「今節」の段（2026-11-30 オーナー承認のモック）。今日走る選手だけ、節の全員の得点率を高い順の棒で
// 並べ、その選手の棒だけ色を付ける。準優の目安（slots 位の得点率）を破線、目安までの差を括弧で出す。
// 棒は 375px で約5px になり1本ずつは押せないので、図全体をなぞると上の1行がその選手に変わる（指を離すと戻る）。
// 取得は今日の出走（getRacerTodayRuns）→ 今節タブと同じ getMeetScoreboard。組み立ては src/pure/racerMeetStanding.js
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getRacerTodayRuns } from "../../services/racerQueries6.js";
import { getMeetScoreboard } from "../../services/meetQueries2.js";
import { parseRaceId } from "../../pure/raceId.js";
import { racerMeetStandingOf, barIndexAt } from "../../pure/racerMeetStanding.js";
import { todayRunsMeetLabel } from "../../pure/racerTodayRuns.js";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { getTodayJST } from "../../utils/dateUtils";
import InlineFetchError from "../InlineFetchError";
import "./RacerMeetStanding.css";

// 節の基準のレース: 今日まだ結果の無い走（残りの予選の数がこのレースから数えられる）。全部終わっていれば最後の走
function baseRunOf(runs) {
  return runs.find((r) => r.finish === null) ?? runs[runs.length - 1];
}

async function loadStanding(racerId) {
  const runs = await getRacerTodayRuns(racerId, getTodayJST());
  if (runs.length === 0) return null;
  const base = baseRunOf(runs);
  const { venueCode } = parseRaceId(base.raceId);
  const board = await getMeetScoreboard(base.raceId, venueCode);
  const standing = racerMeetStandingOf(board, racerId);
  if (!standing) return null;
  return {
    ...standing,
    // 今日の走が全部終わった後は、基準のレースが残りに数えられてしまうので残りは出さない
    remaining: base.finish === null ? standing.remaining : null,
    meetLabel: todayRunsMeetLabel(runs),
    meetPath: board?.meetStart ? `/venue/${venueCode}/meet/${board.meetStart}` : null,
  };
}

function useStanding(racerId) {
  const [load, setLoad] = useState({ key: null });
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${racerId}:${reloadKey}`;
  useEffect(() => {
    let cancelled = false;
    loadStanding(racerId)
      .then((data) => !cancelled && setLoad({ key, data }))
      .catch((err) => {
        console.error("今節の順位の取得エラー:", err?.message ?? String(err));
        if (!cancelled) setLoad({ key, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, key]);
  return { load: load.key === key ? load : null, retry: () => setReloadKey((k) => k + 1) };
}

const fmt = (v) => v.toFixed(2);
const pct = (v, max) => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
const centerOf = (i, n) => `calc(${i + 0.5} / ${n} * 100%)`;

function Readout({ bar, isMe }) {
  return (
    <p className="racer-meet-standing__readout" aria-live="polite">
      <b className={isMe ? "racer-meet-standing__me-text" : undefined}>
        {bar.rank}位 <span translate="no">{bar.playerName}</span> {fmt(bar.rate)}
      </b>
      ・{bar.runs}走
      <span>棒をなぞると、その選手の順位・名前・得点率に変わる</span>
    </p>
  );
}

function Plot({ s, active, setActive }) {
  const n = s.bars.length;
  const me = s.bars[s.meIndex];
  const maxRuns = Math.max(...s.bars.map((b) => b.runs));
  const pick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setActive(barIndexAt((e.clientX - rect.left) / rect.width, n));
  };
  const onKey = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, active + step)));
  };
  const borderPct = s.border === null ? null : pct(s.border, s.yMax);
  const label = `出場${n}人の得点率を高い順に並べた棒。${me.playerName}は${me.rank}位の${fmt(me.rate)}` +
    (s.border === null ? "" : `、準優の目安は${s.slots}位の${fmt(s.border)}`);
  return (
    <div
      className="racer-meet-standing__plot"
      tabIndex={0}
      role="img"
      aria-label={label}
      onPointerMove={pick}
      onPointerDown={pick}
      onPointerLeave={() => setActive(s.meIndex)}
      onPointerUp={(e) => e.pointerType !== "mouse" && setActive(s.meIndex)}
      onKeyDown={onKey}
      onBlur={() => setActive(s.meIndex)}
    >
      <div className="racer-meet-standing__zone" style={{ width: `calc(${s.slots} / ${n} * 100%)` }}>
        <span>準優 {s.slots}人</span>
      </div>
      {borderPct && (
        <div className="racer-meet-standing__line" style={{ bottom: borderPct }}>
          <span>目安 {fmt(s.border)}</span>
        </div>
      )}
      <div className="racer-meet-standing__cursor" style={{ left: centerOf(active, n) }} />
      {borderPct && s.gap > 0 && (
        <div
          className="racer-meet-standing__gap"
          style={{ left: centerOf(s.meIndex, n), bottom: borderPct, height: `calc(${pct(me.rate, s.yMax)} - ${borderPct})` }}
        >
          <span>+{fmt(s.gap)}</span>
        </div>
      )}
      <div className="racer-meet-standing__bars">
        {s.bars.map((b, i) => (
          <i
            key={b.racerId}
            className={i === s.meIndex ? "is-me" : b.runs < maxRuns ? "is-few" : undefined}
            style={{ height: pct(b.rate, s.yMax) }}
          />
        ))}
      </div>
    </div>
  );
}

function GapText({ s }) {
  if (s.prelimOver) return <p className="racer-meet-standing__gap-text">予選の順位（予選の終了時点）</p>;
  if (s.border === null) return <p className="racer-meet-standing__gap-text">まだ走っていない選手がいるので、準優の目安は出していない</p>;
  const side = s.gap >= 0 ? "上" : "下";
  return (
    <p className="racer-meet-standing__gap-text">
      準優の目安より <b>{fmt(Math.abs(s.gap))}</b> {side}
      {s.remaining > 0 && `・残りの予選 ${s.remaining}走`}
    </p>
  );
}

/** @param {{racerId: string}} props */
export default function RacerMeetStanding({ racerId }) {
  const localize = useLocalizedPath();
  const { load, retry } = useStanding(racerId);
  const [activeFor, setActiveFor] = useState(null);
  if (!load) return null;
  if (load.failed) {
    return (
      <section className="racer-meet-standing" aria-label="今節">
        <InlineFetchError message="今節の順位を取得できませんでした" onRetry={retry} />
      </section>
    );
  }
  const s = load.data;
  if (!s) return null;
  const me = s.bars[s.meIndex];
  const active = activeFor ?? s.meIndex;
  return (
    <section className="racer-meet-standing" aria-label="今節">
      <h2 className="racer-meet-standing__title">今節{s.meetLabel && <small>{s.meetLabel}・結果の出たレースまで</small>}</h2>
      <p className="racer-meet-standing__rank">
        <span className="racer-meet-standing__rank-n">{me.rank}</span>位
        <small>/ {s.bars.length}人（予選の得点率の順位）・得点率 {fmt(me.rate)}・{me.runs}走</small>
      </p>
      <GapText s={s} />
      <Readout bar={s.bars[active]} isMe={active === s.meIndex} />
      <Plot s={s} active={active} setActive={setActiveFor} />
      <div className="racer-meet-standing__axis">
        <span>1位</span>
        <span style={{ left: centerOf(Math.min(s.slots, s.bars.length) - 1, s.bars.length) }}>{s.slots}位</span>
        <span>{s.bars.length}位</span>
      </div>
      <p className="racer-meet-standing__legend">
        棒の高さは得点率（0〜{s.yMax}）。薄い棒は、ほかの選手より走った回数が少ない選手（得点率がぶれやすい）。目安は{s.slots}位の得点率
      </p>
      {s.meetPath && (
        <p className="racer-meet-standing__legend">
          全員の順位は<Link to={localize(s.meetPath)}>節のページ</Link>に
        </p>
      )}
    </section>
  );
}
