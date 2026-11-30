/**
 * オリジナル展示の過去分（段1）の V0（shadow の mode）。設計: docs/design/past-data-backfill/oriten-backfill.md §6。
 * どのデータの表にも書かない（書くのは共通ラッパが保存する cursor・last_report だけ）。
 *   (a) 当時の値か: 本体に定時で保存したレース（091、2026-09-21〜）を日ごとに最大5レース取り直し、computeOritenHash を
 *       保存済みの content_hash と比べる（parser_version が同じ物）。300 件で止める。言えるのは「保存から約2か月の間に変わっていない」まで
 *   (b) N と会場の休みの線・2024 年のファイルの形: kb の期間を、月に2日（11日・25日）、会場ごとに1レース抜き取り、
 *       日ごと・会場ごとの 200 の割合と unrecognized の数（race_id と異常の1行目は最大20件）を数える
 * 数は cursor.v0.night で数え、1夜の上限（台帳に書かないので台帳では数えない）を同じく掛ける。
 */
import { KB_LAST_DATE } from "../kbArchiveBoundary.js";
import { buildOritenUrl } from "./boatcastClient.js";
import { computeOritenHash } from "./oritenRows.js";
import { venueOfRaceId } from "./publicMap.js";
import { ORITEN_BACKFILL_POLICY as P } from "./oritenBackfillPlan.js";

export const V0_POLICY = Object.freeze({
  storedFrom: "2026-09-21", // 091 の定時の取得の始まり（race_original_exhibition の最古。事前の読み取りで確かめる）
  perDay: 5,
  target: 300,
  passRate: 0.99, // 目安（根拠なし）
  kbDays: ["11", "25"],
  maxMismatches: 20,
  // V0 は live の段を使わず、段を入れる前の値（1起動60件・1夜1000件）のまま（審査 2026-11-30）
  perRunLimit: 60,
  nightlyCap: 1000,
});

const addDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** 並びから k 件を端から端まで均等に選ぶ（純関数） */
export function pickSpread(rows, k) {
  if (rows.length <= k) return [...rows];
  return Array.from({ length: k }, (_, i) => rows[Math.round((i * (rows.length - 1)) / (k - 1))]);
}

/** kb の期間の抜き取りの日（月に2日。from〜to の内、古い順。純関数） */
export function kbSampleDates(from = P.oldestDate, to = KB_LAST_DATE, days = V0_POLICY.kbDays) {
  const out = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
    for (const d of days) {
      const date = `${m}-${d}`;
      if (date >= from && date <= to) out.push(date);
    }
    const [y, mo] = m.split("-").map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  }
  return out;
}

/** (a) の結論（純関数）。300 件に届くまでは pass を出さない */
export function v0Verdict(a, policy = V0_POLICY) {
  if (a.compared < policy.target) return { pass: null, rate: a.compared ? a.match / a.compared : null };
  const rate = a.match / a.compared;
  return { pass: rate >= policy.passRate, rate };
}

export function initialV0() {
  return {
    phase: "a", date: V0_POLICY.storedFrom, kbIndex: 0, night: { id: null, n: 0 },
    a: { compared: 0, match: 0, mismatch: 0, missing: 0, otherVersion: 0, mismatches: [] },
    b: { dates: {}, venues: {}, unrecognized: 0, unrecognizedIds: [] },
  };
}

/** 1日ぶんの抜き取りの対象。(a) は保存済みの行、(b) は会場ごとの最初のレース。null なら段を終えた */
async function nextBatch(env, v0) {
  if (v0.phase === "a") {
    if (v0.a.compared >= V0_POLICY.target || v0.date > env.lastDate) {
      Object.assign(v0, { phase: "b" });
      return nextBatch(env, v0);
    }
    const stored = await env.io.listStoredOriten(env.ctx.client, v0.date);
    return { date: v0.date, items: pickSpread(stored, V0_POLICY.perDay).map((r) => ({ raceId: r.race_id, stored: r })) };
  }
  const dates = kbSampleDates();
  if (v0.kbIndex >= dates.length) {
    v0.phase = "done";
    return null;
  }
  const date = dates[v0.kbIndex];
  const { targets } = await env.io.listTargets(env.ctx.client, date);
  const firstByVenue = new Map();
  for (const t of targets) if (!firstByVenue.has(venueOfRaceId(t.raceId))) firstByVenue.set(venueOfRaceId(t.raceId), t);
  return { date, items: [...firstByVenue.values()].map((t) => ({ raceId: t.raceId })) };
}

/** 429・503・ブレーカーは今夜を止める、5xx・時間切れはこの起動を止める（live と同じ） */
function stopOf(res) {
  if (res.breakerOpen || res.status === 429 || res.status === 503) return "stop_night";
  if (res.timedOut || (res.status !== 200 && res.status !== 403)) return "error";
  return null;
}

function tallyA(v0, { raceId, stored }, res) {
  const a = v0.a;
  if (res.status === 403) return void (a.missing += 1);
  if (stored.parser_version !== res.parsed?.parserVersion) return void (a.otherVersion += 1);
  a.compared += 1;
  if (computeOritenHash(res.parsed) === stored.content_hash) a.match += 1;
  else {
    a.mismatch += 1;
    if (a.mismatches.length < V0_POLICY.maxMismatches) a.mismatches.push(raceId);
  }
}

function tallyB(v0, date, { raceId }, res) {
  const b = v0.b;
  const jo = venueOfRaceId(raceId);
  const hit = res.status === 200 ? 1 : 0;
  const d = b.dates[date] ?? { targets: 0, ok: 0 };
  const v = b.venues[jo] ?? { targets: 0, ok: 0 };
  b.dates = { ...b.dates, [date]: { targets: d.targets + 1, ok: d.ok + hit } };
  b.venues = { ...b.venues, [jo]: { targets: v.targets + 1, ok: v.ok + hit } };
  if (res.status === 200 && res.parsed?.status === "unrecognized") {
    b.unrecognized += 1;
    // どの日・会場かを後から確かめるため、race_id と構造の異常の1行目を残す（2026-12-01 の V0 は数しか無く特定できなかった）
    const ids = b.unrecognizedIds ?? [];
    if (ids.length < V0_POLICY.maxMismatches) b.unrecognizedIds = [...ids, { raceId, anomaly: res.parsed.anomalies?.[0] ?? null }];
  }
}

/**
 * shadow の1起動。env は oritenBackfillJob.js の物（ctx・io・cursor・win・lastDate）。helpers は取得とカナリア。
 * 止めるときは {stop} を返し、呼び出し側が今夜を止める・off にする。1日ぶんの抜き取りは、残りの数が足りるときだけ始める
 * （途中で切って同じ日を二重に数えない）。
 */
export async function runV0(env, helpers) {
  const v0 = { ...initialV0(), ...(env.cursor.v0 ?? {}) };
  if (v0.night.id !== env.win.nightId) v0.night = { id: env.win.nightId, n: 0 };
  env.cursor.v0 = v0;
  const count = { tried: 0 };
  for (;;) {
    if (env.ctx.shouldStop() || v0.phase === "done") return count;
    const batch = await nextBatch(env, v0);
    if (!batch) return count;
    const budget = Math.min(V0_POLICY.perRunLimit - count.tried, V0_POLICY.nightlyCap - v0.night.n);
    if (batch.items.length > budget) return count;
    const stop = await runBatch(env, v0, batch, helpers, count);
    if (stop) return { ...count, ...stop };
    if (v0.phase === "a") v0.date = addDay(v0.date);
    else v0.kbIndex += 1;
  }
}

/** 1日ぶんを取って数える。数え終えるまで確定しない（途中で止めたら戻し、次の起動が同じ日を数え直す）。止めるなら {stop, detail} */
async function runBatch(env, v0, batch, { fetchOne, canaryProblem }, count) {
  const saved = JSON.stringify({ a: v0.a, b: v0.b });
  const halt = (stop, detail) => (Object.assign(v0, JSON.parse(saved)), { stop, detail });
  for (const item of batch.items) {
    if (count.tried > 0 && count.tried % P.canaryEvery === 0) {
      const p = await canaryProblem(env);
      if (p) return halt(p === "breaker" ? "stop_night" : "off", p);
    }
    const res = await fetchOne(buildOritenUrl(item.raceId), env.fetchDeps);
    count.tried += 1;
    v0.night.n += 1;
    const stop = stopOf(res);
    if (stop) return halt(stop, res.error ?? `HTTP ${res.status}`);
    if (v0.phase === "a") tallyA(v0, item, res);
    else tallyB(v0, batch.date, item, res);
  }
  return null;
}
