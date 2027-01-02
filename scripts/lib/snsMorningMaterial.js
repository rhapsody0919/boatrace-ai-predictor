/**
 * 毎朝の /today の X 投稿の材料を読む（docs/design/morning-post-rebuild/plan.md §2）。返すのは scripts/lib/pure/morningMaterial.js の MorningMaterial。
 * 読み取りだけ（service_role の PostgREST、snsSendRunner.js の createPostgrestReader）。失敗は投げる（次の5分でやり直す）。
 * 材料がそろわない（朝の一覧が未公開・今日のアラートの行が無い・昨日の要約が今朝の物でない）ときは { ready: false, reason } を返す
 *
 * - 崩れやすさは朝の一覧の notes.inCaution（/today と同じ値。昨日の分も朝の値のまま残る）。締切だけは races の今の時刻（一覧の start_time は生成の後の変更を含まない）
 * - 昨日のアラートの結果は outer_alert_daily の race_date=昨日 の alerts（07:40 の GHA が今朝書く。pos が着、excluded が数えない印）
 * - 昨日の1号艇の着は race_results（数えるのは src/pure/aiPredictionFavList.js の isCountedResult と同じ）
 * - 優勝戦は race_conditions.race_stage と race_series.kind（races.race_grade は QC シリーズが G1 で入るので使わない）
 */
import { isCountedResult } from "../../src/pure/aiPredictionFavList.js";
import { isCancellationConfirmed } from "./cancellationStatus.js";
import { V3_FINAL } from "./snsTodayDigestV3Base.js";
import { MORNING_FINAL_KINDS, daysBefore } from "./pure/morningPostType.js";

const PAGE = 1000;
const CHUNK = 150;
const name = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const hm = (t) => (typeof t === "string" ? t.slice(0, 5) : null);
const jstDay = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);

/** 1000行で黙って切れる表を、並びを固定して1000行ずつ読む */
async function readAll(db, path) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const rows = await db(`${path}&limit=${PAGE}&offset=${offset}`);
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
/** in.(...) を CHUNK ずつに分けて読む。race_entries は (race_id, boat_number) で並べて、ページの境で行が揺れないようにする */
async function readIn(db, table, column, ids, select, extra = "") {
  const order = table === "race_entries" ? "race_id,boat_number" : "race_id";
  const list = [...new Set(ids)];
  const out = [];
  for (let i = 0; i < list.length; i += CHUNK) {
    const part = list.slice(i, i + CHUNK).map((x) => encodeURIComponent(x)).join(",");
    out.push(...(await readAll(db, `${table}?${column}=in.(${part})${extra}&select=${select}&order=${order}`)));
  }
  return out;
}
const day = (date) => encodeURIComponent(`${date}*`);
const notesOf = (db, date) => db(`morning_digest_days?digest_date=eq.${date}&select=generated_at,notes`).then((r) => r[0] ?? null);
/** rank1〜rank6（着順の艇番）から、その艇の着。無ければ null */
const rankOf = (result, boat) => {
  const i = [1, 2, 3, 4, 5, 6].find((n) => result?.[`rank${n}`] === boat);
  return i ?? null;
};

/**
 * @param {(path: string) => Promise<any[]>} db
 * @param {{date: string, sendAt: string}} when
 * @returns {Promise<{ready: true, material: import("./pure/morningMaterial.js").MorningMaterial} | {ready: false, reason: string}>}
 */
export async function loadMorningMaterial(db, { date, sendAt }) {
  const yday = daysBefore(date, 1);
  const [today, preds, daily] = await Promise.all([
    notesOf(db, date),
    readAll(db, `outer_alert_predictions?race_date=eq.${date}&select=race_id,p_win,alert5_band,alert6_band&order=race_id`),
    db(`outer_alert_daily?race_date=eq.${yday}&select=alerts,generated_at`).then((r) => r[0] ?? null),
  ]);
  if (!today?.generated_at || !today.notes?.inCaution) return { ready: false, reason: "digest_not_ready" };
  if (!preds.length) return { ready: false, reason: "alerts_not_ready" };
  if (!daily?.generated_at || jstDay(daily.generated_at) !== date) return { ready: false, reason: "daily_not_ready" };

  const [races, rookieRows, conditions] = await Promise.all([
    readAll(db, `races?race_date=eq.${date}&select=race_id,venue_code,race_number,start_time,cancellation_status&order=race_id`),
    readAll(db, `rookie_daily?race_date=eq.${date}&select=racer_id,first_run_date,race_ids&order=racer_id`),
    readAll(db, `race_conditions?race_id=like.${day(date)}&race_stage=eq.${encodeURIComponent(V3_FINAL)}&select=race_id&order=race_id`),
  ]);
  const raceOf = new Map(races.map((r) => [r.race_id, r]));
  const live = (id) => raceOf.has(id) && !isCancellationConfirmed(raceOf.get(id).cancellation_status);
  const alertRows = preds.flatMap((p) => [5, 6].filter((b) => p[`alert${b}_band`] != null && live(p.race_id)).map((boat) => ({ race_id: p.race_id, boat })));
  const rookieRaceIds = rookieRows.flatMap((r) => r.race_ids);
  const finalIds = conditions.map((c) => c.race_id).filter(live);
  const entries = await readIn(db, "race_entries", "race_id", [...alertRows.map((a) => a.race_id), ...rookieRaceIds, ...finalIds], "race_id,boat_number,racer_id,player_name,grade,is_absent");
  const entry = (raceId, boat) => entries.find((e) => e.race_id === raceId && e.boat_number === boat);
  const place = (id) => ({ race_id: id, venue: raceOf.get(id).venue_code, rno: raceOf.get(id).race_number, start: hm(raceOf.get(id).start_time) });

  const alertBoats = new Map();
  for (const a of alertRows) alertBoats.set(a.race_id, [...(alertBoats.get(a.race_id) ?? []), a.boat]);
  const alerts = alertRows
    .filter((a) => entry(a.race_id, a.boat) && !entry(a.race_id, a.boat).is_absent)
    .map((a) => ({ ...place(a.race_id), boat: a.boat, name: name(entry(a.race_id, a.boat).player_name), grade: entry(a.race_id, a.boat).grade ?? "" }));
  const rookies = rookieRows.map((r) => {
    const mine = entries.filter((e) => e.racer_id === r.racer_id && r.race_ids.includes(e.race_id) && !e.is_absent && live(e.race_id));
    return {
      racer_id: r.racer_id, name: name(mine[0]?.player_name), grade: mine[0]?.grade ?? "", firstRunDate: r.first_run_date,
      races: mine.map((e) => ({ ...place(e.race_id), boat: e.boat_number })).sort((a, b) => a.start.localeCompare(b.start)),
    };
  }).filter((r) => r.races.length);

  const ic = today.notes.inCaution;
  return {
    ready: true,
    material: {
      date, sendAt, racesTotal: ic.racesTotal, racesLive: races.filter((r) => live(r.race_id)).length,
      races: ic.races.filter((r) => live(r.race_id)).map((r) => ({ ...place(r.race_id), pct: r.pct, level: r.level, alertBoats: alertBoats.get(r.race_id) ?? [] })),
      alerts, rookies,
      yesterday: await loadYesterday(db, yday, daily),
      finals: await loadFinals(db, { date, finalIds, place, entry, preds }),
    },
  };
}

/** 昨日の答え合わせの材料。昨日の一覧が無い日は null */
async function loadYesterday(db, yday, daily) {
  const notes = await notesOf(db, yday);
  if (!notes?.notes?.inCaution) return null;
  const high = notes.notes.inCaution.races.filter((r) => r.level === "high");
  const alerts = daily.alerts ?? [];
  const ids = [...high.map((r) => r.race_id), ...alerts.map((a) => a.race_id)];
  const [results, races, entries] = await Promise.all([
    readIn(db, "race_results", "race_id", ids, "race_id,rank1,rank2,rank3,rank4,rank5,rank6,refund_boats"),
    readIn(db, "races", "race_id", ids, "race_id,venue_code,race_number,cancellation_status"),
    readIn(db, "race_entries", "race_id", alerts.map((a) => a.race_id), "race_id,boat_number,player_name,grade"),
  ]);
  const resultOf = new Map(results.map((r) => [r.race_id, r]));
  const raceOf = new Map(races.map((r) => [r.race_id, r]));
  const cancelled = (id) => isCancellationConfirmed(raceOf.get(id)?.cancellation_status);
  const caution = high.filter((r) => !cancelled(r.race_id)).map((r) => {
    const res = resultOf.get(r.race_id);
    const counted = Boolean(res && isCountedResult(res));
    return { race_id: r.race_id, venue: r.venue_code, rno: r.race_number, pct: r.pct, boat1Rank: counted ? rankOf(res, 1) : null, counted };
  });
  return {
    date: yday,
    complete: caution.every((r) => resultOf.has(r.race_id)),
    alerts: alerts.map((a) => {
      const e = entries.find((x) => x.race_id === a.race_id && x.boat_number === a.boat);
      return { race_id: a.race_id, venue: raceOf.get(a.race_id)?.venue_code, rno: raceOf.get(a.race_id)?.race_number, boat: a.boat, name: name(e?.player_name), grade: e?.grade ?? "", rank: a.excluded ? null : (a.pos ?? null), excluded: Boolean(a.excluded) };
    }),
    caution,
  };
}

/** 今日の優勝戦。型4 の節の種類（SG・G1）の物だけ、6艇の見込みと今節の着を足す */
async function loadFinals(db, { date, finalIds, place, entry, preds }) {
  if (!finalIds.length) return [];
  const series = await db(`race_series?start_date=lte.${date}&end_date=gte.${date}&select=venue_code,start_date,title,kind`);
  const out = [];
  for (const id of finalIds) {
    const p = place(id);
    const s = series.find((x) => x.venue_code === p.venue);
    if (!s) continue;
    const final = { ...p, kind: s.kind, title: s.title, boats: [] };
    if (MORNING_FINAL_KINDS.includes(s.kind)) {
      const pWin = preds.find((x) => x.race_id === id)?.p_win ?? [];
      const boats = [1, 2, 3, 4, 5, 6].map((b) => ({ boat: b, e: entry(id, b) })).filter((x) => x.e);
      const from = `${s.start_date}-${String(p.venue).padStart(2, "0")}`;
      // 今節の走だけ（節の開始日〜昨日）。選手の全期間を読まない
      const runs = await readIn(db, "race_entries", "racer_id", boats.map((x) => x.e.racer_id), "race_id,boat_number,racer_id", `&race_id=gte.${s.start_date}&race_id=lt.${date}`);
      const mine = runs.filter((r) => r.race_id >= from && r.race_id < date && r.race_id.slice(11, 13) === from.slice(11, 13));
      const results = await readIn(db, "race_results", "race_id", mine.map((r) => r.race_id), "race_id,rank1,rank2,rank3,rank4,rank5,rank6");
      const resultOf = new Map(results.map((r) => [r.race_id, r]));
      final.boats = boats.map(({ boat, e }) => ({
        boat, name: name(e.player_name), grade: e.grade ?? "", pWin: pWin[boat - 1] ?? 0,
        meet: mine.filter((r) => r.racer_id === e.racer_id).sort((a, b) => a.race_id.localeCompare(b.race_id)).map((r) => rankOf(resultOf.get(r.race_id), r.boat_number)).filter(Number.isInteger),
      }));
    }
    out.push(final);
  }
  return out;
}
