// 選手ページの「今節」の段（2026-11-30 オーナー承認のモック）。今日走る選手だけ、節の全員の得点率を高い順の棒で
// 並べ、その選手の棒だけ色を付ける。準優の目安（slots 位の得点率）を破線、目安までの差を括弧で出す。
// 棒は 375px で約5px になり1本ずつは押せないので、図全体をなぞると上の1行がその選手に変わる（指を離すと戻る）。
// 取得は今日の出走（getRacerTodayRuns）→ 今節タブと同じ getMeetScoreboard。組み立ては src/pure/racerMeetStanding.js
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getRacerTodayRuns } from "../../services/racerQueries6.js";
import { getMeetScoreboard } from "../../services/meetQueries2.js";
import { parseRaceId } from "../../pure/raceId.js";
import { racerMeetStandingOf, excludedReasonKey, excludedReasonOf, barIndexAt, baseRaceIdOf } from "../../pure/racerMeetStanding.js";
import { todayRunsMeetLabel } from "../../pure/racerTodayRuns.js";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { getTodayJST } from "../../utils/dateUtils";
import InlineFetchError from "../InlineFetchError";
import { getRacerRaceHistory } from "../../services/racerQueries2.js";
import { aggregateRacerVenueBoatStats } from "../../utils/racerVenueBoatStats.js";
import { pickContextRun, meetFinishRuns } from "../../pure/racerTodayContext.js";
import RacerMeetFinishLine, { RacerMeetRefetching } from "./RacerMeetFinishLine";
import "./RacerMeetStanding.css";

// 今節の着順（P-05）。前の日までは今日の出走のカードの「今節の着順」と同じ数え方（会場の走の履歴・meetFinishRuns）、
// 今日の結果の出た走も同じ履歴から入れる（着の無い走は公式の記号。F 等を返還にまとめない）。失敗は段の全体を失敗にせず、着順の欄だけ "failed" にする。履歴は withCache（今日の出走のカードと同じ鍵）
async function loadFinishes(racerId, runs) {
  try {
    const run = pickContextRun(runs);
    const history = await getRacerRaceHistory(racerId);
    const stats = aggregateRacerVenueBoatStats(history, Number(run.raceId.slice(11, 13)), null, null, null);
    return meetFinishRuns(stats?.matchedRaces, run.raceId.slice(0, 10), { includeToday: true });
  } catch (err) {
    console.error("今節の着順の取得エラー:", err?.message ?? String(err));
    return "failed";
  }
}

// 順位の欄の分。失敗は投げずに standingFailed にする（順位の欄だけ取り直せる形）
async function loadBoard(racerId, runs) {
  const baseRaceId = baseRaceIdOf(runs);
  const { venueCode } = parseRaceId(runs[0].raceId);
  try {
    const board = await getMeetScoreboard(baseRaceId, venueCode);
    const standing = board ? racerMeetStandingOf(board, racerId, baseRaceId) : null;
    return {
      ...(standing ?? {}),
      hasStanding: Boolean(standing),
      excludedReason: standing ? null : excludedReasonOf(board, racerId),
      standingFailed: false,
      meetPath: board?.meetStart ? `/venue/${venueCode}/meet/${board.meetStart}` : null,
    };
  } catch (err) {
    console.error("今節の順位の取得エラー:", err?.message ?? String(err));
    return { hasStanding: false, standingFailed: true, meetPath: null };
  }
}

// 2段で取る。今日の走が分かった時点で段の枠（高さを取った空の段）を出し、節の得点が届いたら中身を入れる。
// 遅れて届く段が上から差し込まれると、目次で飛んだ先や読んでいる所が押し下がるため（#3831 の E2E）
// 節の得点が取れない・空のときも段は出す（着順だけ、または結果の出た走が無いという短い段）
async function loadStanding(racerId, onRuns) {
  const runs = await getRacerTodayRuns(racerId, getTodayJST());
  // 節の初日で今日の走の結果がまだ無ければ、この節の結果は無い。順位も着順も取りに行かず、短い段だけにする
  if (runs.length > 0 && runs.every((r) => r.seriesDay === 1 && r.finish === null)) {
    return { hasStanding: false, standingFailed: false, finishes: null, runs, meetLabel: todayRunsMeetLabel(runs) };
  }
  onRuns(runs.length > 0);
  if (runs.length === 0) return null;
  const [board, finishes] = await Promise.all([loadBoard(racerId, runs), loadFinishes(racerId, runs)]);
  return { ...board, meetLabel: todayRunsMeetLabel(runs), finishes, runs, venueName: runs[0].venueName ?? null };
}

function useStanding(racerId, latestRaceDate) {
  const [load, setLoad] = useState({ key: null });
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${racerId}:${reloadKey}`;
  useEffect(() => {
    let cancelled = false;
    const set = (v) => !cancelled && setLoad({ key, ...v });
    loadStanding(racerId, (pending) => set({ pending }))
      .then((data) => set({ data }))
      .catch((err) => {
        console.error("今節の順位の取得エラー:", err?.message ?? String(err));
        set({ failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, key]);
  // 欄ごとの取り直し。読めているほうの欄は残し、押した欄だけ読み込み中にする（どちらの読みも失敗を値で返す）
  const patch = (part) => setLoad((l) => (l.key === key ? { ...l, data: { ...l.data, ...part } } : l));
  const retryFinishes = () => {
    patch({ finishes: "loading" });
    loadFinishes(racerId, load.data.runs).then((finishes) => patch({ finishes }));
  };
  // 今日の走の読みから失敗したときは全部を取り直す。読み込み中の枠を先に置く（段を一度消さない）
  const retry = () => {
    if (load.data) {
      patch({ standingFailed: "loading" });
      loadBoard(racerId, load.data.runs).then(patch);
      return;
    }
    setLoad({ key: `${racerId}:${reloadKey + 1}`, pending: true });
    setReloadKey(reloadKey + 1);
  };
  // 走の読みが返る前でも、最新の出走の日が今日なら走っているので枠を置く。古い種・節の次の日は今日と合わず、空きは作らない
  const waiting = latestRaceDate === getTodayJST() ? { pending: true } : null;
  return { load: load.key === key ? load : waiting, retry, retryFinishes };
}

const fmt = (v) => v.toFixed(2);
// 併催の G2 は準優が無く、節のページと同じく優勝戦の目安（6位）
const goalName = (s) => (s.goal === "final" ? "優勝戦の目安" : "準優の目安");
const goalShort = (s) => (s.goal === "final" ? "優勝戦" : "準優");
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
  // 線が同率で割れているときは、帯を同率の塊の手前で止め、塊は別の枠（どちらとも決めない）で囲む
  const zoneEnd = s.tie ? s.tie.rank - 1 : s.slots;
  const label = `順位の対象の${n}人の得点率を高い順に並べた棒。${me.playerName}は${me.rank}位の${fmt(me.rate)}` +
    (s.border === null ? "" : `、${goalName(s)}は${s.slots}位の${fmt(s.border)}`);
  return (
    <div
      className="racer-meet-standing__plot"
      tabIndex={0}
      role="img"
      aria-label={label}
      onPointerMove={pick}
      onPointerDown={pick}
      // 指は離した後も選んだ選手を残す（タップで確かめられるように）。マウスは図から出たら本人へ戻す
      onPointerLeave={(e) => e.pointerType === "mouse" && setActive(s.meIndex)}
      onKeyDown={onKey}
      onBlur={() => setActive(s.meIndex)}
    >
      <div className="racer-meet-standing__zone" style={{ width: `calc(${zoneEnd} / ${n} * 100%)` }}>
        <span>{s.prelimOver ? `予選 ${zoneEnd}位まで` : `${goalShort(s)} ${zoneEnd}人`}</span>
      </div>
      {s.tie && (
        <div className="racer-meet-standing__tie" style={{ left: `calc(${zoneEnd} / ${n} * 100%)`, width: `calc(${s.tie.tied} / ${n} * 100%)` }} />
      )}
      {borderPct && !s.prelimOver && (
        <div className="racer-meet-standing__line" style={{ bottom: borderPct }}>
          <span>目安 {fmt(s.border)}</span>
        </div>
      )}
      <div className="racer-meet-standing__cursor" style={{ left: centerOf(active, n) }} />
      {borderPct && !s.prelimOver && s.gap > 0 && (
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
  const P = (children) => <p className="racer-meet-standing__gap-text">{children}</p>;
  if (s.prelimOver) return P("予選の順位（予選の終了時点）");
  if (s.border === null) return P(`まだ走っていない選手がいるので、${goalName(s)}は出していない`);
  const me = s.bars[s.meIndex];
  const rest = s.remaining > 0 ? `・残りの予選 ${s.remaining}走` + (s.needed > 0 && !s.tie ? `（今の目安のままなら要る点 ${s.needed}）` : "") : "";
  if (s.tie && me.rank === s.tie.rank) return P(`${s.slots}位の線で${s.tie.tied}人が同率（${s.tie.rank}位）。残る席は${s.tie.seats}${rest}`);
  if (s.gap === 0) return P(`${goalName(s)}と同じ得点率${rest}`);
  return P(<>{goalName(s)}より <b>{fmt(Math.abs(s.gap))}</b> {s.gap > 0 ? "上" : "下"}{rest}</>);
}

// 届く前の高さの確保（CSS の min-height）は、失敗が決まったら外す。残すと下の空きが読み込み中に見える
// 着順の取り直しの間（"loading"）も高さの確保を外したまま（戻すと段が伸びて跳ねる）
const finishesMissing = (finishes) => finishes === "failed" || finishes === "loading";
const sectionClass = (failed) => `racer-meet-standing${failed ? " racer-meet-standing--failed" : ""}`;

function MeetPageLink({ meetPath }) {
  const localize = useLocalizedPath();
  if (!meetPath) return null;
  return (
    <p className="racer-meet-standing__legend">
      全員の順位は<Link to={localize(meetPath)}>節のページ</Link>に
    </p>
  );
}

// 順位を出さない理由の1行。順位の対象から外れた理由が分かる時だけそう書き、ほかはまだ無い物を言う
function noStandingText(s, t) {
  if (s.excludedReason) {
    const reason = excludedReasonKey(s.excludedReason);
    return reason ? `得点率の順位なし：${t(`meetTab.excludedReason_${reason}`)}` : "今節の順位は出ていません";
  }
  // 予選を走っていない選手は待っても順位が出ないので「まだ」と書かない
  if (s.finishes) return "今節の順位は出ていません";
  // 今日の走は終わっている（返還・落水の直後など）のに、着順も順位もまだ無い
  if (s.runs.some((r) => r.finish !== null && r.finish !== "不成立")) return "今日の結果は集計中";
  return "今節の結果はまだありません";
}

// 順位が出せない段。中身が少ないので高さの確保は外す
function NoStanding({ load, retry, retryFinishes }) {
  const { t } = useTranslation();
  const s = load.data;
  const failed = load.failed || s?.standingFailed;
  const what = load.failed ? "順位と着順" : "順位";
  return (
    <section className={sectionClass(true)} aria-label="今節">
      <h2 className="racer-meet-standing__title">今節{s?.meetLabel && <small>{s.meetLabel}</small>}</h2>
      {!failed && <p className="racer-meet-standing__legend">{noStandingText(s, t)}</p>}
      {failed === "loading" && <RacerMeetRefetching what="順位" onRetry={retry} />}
      {failed === true && <InlineFetchError message={`今節の${what}を読み込めませんでした。`} onRetry={retry} />}
      {s && <RacerMeetFinishLine finishes={s.finishes} venueName={s.venueName} onRetry={retryFinishes} />}
      {s?.excludedReason && <MeetPageLink meetPath={s.meetPath} />}
    </section>
  );
}

/**
 * @param {{racerId: string, latestRaceDate?: string|null}} props
 * latestRaceDate は最新の出走の日（種かページの基本の取得。問い合わせは増やさない）。今日なら走っているので、今日の走の読みを
 * 待たずに段の高さを取る（useStanding）
 */
export default function RacerMeetStanding({ racerId, latestRaceDate }) {
  const { load, retry, retryFinishes } = useStanding(racerId, latestRaceDate);
  const [activeFor, setActiveFor] = useState(null);
  if (!load) return null;
  if (load.pending) {
    return (
      <section className="racer-meet-standing" aria-label="今節" aria-busy="true">
        <h2 className="racer-meet-standing__title">今節</h2>
        <p className="racer-meet-standing__legend">今節の順位と着順を読み込み中…</p>
      </section>
    );
  }
  const s = load.data;
  if (load.failed || s?.standingFailed || (s && !s.hasStanding)) return <NoStanding load={load} retry={retry} retryFinishes={retryFinishes} />;
  if (!s) return null;
  const me = s.bars[s.meIndex];
  const active = activeFor ?? s.meIndex;
  return (
    <section className={sectionClass(finishesMissing(s.finishes))} aria-label="今節">
      <h2 className="racer-meet-standing__title">今節{s.meetLabel && <small>{s.meetLabel}・{s.prelimOver ? "予選の終了時点" : "結果の出たレースまで"}</small>}</h2>
      <p className="racer-meet-standing__rank">
        <span className="racer-meet-standing__rank-n">{me.rank}</span>位
        <small>/ {s.bars.length}人</small>
        <small>（予選の得点率の順位）・得点率 {fmt(me.rate)}・{me.runs}走</small>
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
        棒の高さは得点率（0〜{s.yMax}）。得点率は予選の得点（1着10点・2着8点・3着6点・4着4点・5着2点・6着1点。ドリーム戦・特選は高い配点、F 等は減点）の合計 ÷ 走数。{s.tie && `破線の枠は${s.tie.rank}位で同率の${s.tie.tied}人（${s.slots}位までに残る席は${s.tie.seats}）。`}薄い棒は、ほかの選手より走った回数が少ない選手。{!s.prelimOver && `目安は${s.slots}位の得点率`}
      </p>
      <RacerMeetFinishLine finishes={s.finishes} venueName={s.venueName} onRetry={retryFinishes} />
      <MeetPageLink meetPath={s.meetPath} />
    </section>
  );
}
