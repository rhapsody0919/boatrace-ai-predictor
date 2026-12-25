/**
 * 締切前の再予想（5・6号艇アラート、ADR-0117）の Vercel Cron の本体。2分ごとに今日のレースを見て、6艇の展示がそろい
 * R−1 の気象が来た（か待ちの期限を過ぎた）レースの木を評価し、outer_alert_live に1回だけ書く（ON CONFLICT DO NOTHING）。
 * 判定と行は src/pure/outerAlertLiveDecide.js、木の評価は outerAlertLiveTrifecta.js。画面はまだ読まない（書くだけ）。
 * 読む量: 先に races だけを読み、窓の中で未書き込みのレースが無ければ終える。材料は展示が6艇そろったレースの分だけ。
 * 朝の予想は温まっている関数の中で日付ごと・レースごとに持つ（無い行と x_morning が null の行は読み直す）。
 * 表を消して作り直す手順（plan.md の公開の条件）があるので、持った行は毎回 generated_at を照らし、違えば捨てて読み直す。
 * モード（scrape_job_state の job='outer_alert_live'）: off は何もしない、shadow は計算だけ、live は書く。
 * x_morning の列か outer_alert_live の表がまだ無い DB（マイグレーション 243 の前）では、何も書かず not_ready を返す。
 */
import { fetchAll, supabase } from "./supabaseClient.js";
import { liveModelsFrom } from "./outerAlertLiveModels.js";
import manifest from "./outerAlertLiveManifest.json" with { type: "json" };
import { firstStageMatrix, lateColumns } from "../../src/pure/outerAlertLiveFeatures.js";
import { trifectaProbabilities } from "../../src/pure/outerAlertLiveTrifecta.js";
import {
  deadlineMs, exhibitionReady, liveDecision, liveRow, morningMatrix, previousRaceWeather, windowReason,
} from "../../src/pure/outerAlertLiveDecide.js";

const BUCKET = "poirot";
/** 列・表が無いときの PostgREST・Postgres のエラーの種類（マイグレーション前は書かずに待つ。ほかのエラーは throw） */
const NOT_READY = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);

const toJstDate = (d) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const idOf = (raceId, rn) => `${raceId.slice(0, -2)}${String(rn).padStart(2, "0")}`;
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const groupBy = (rows, key) => rows.reduce((m, r) => m.set(r[key], [...(m.get(r[key]) ?? []), r]), new Map());
const boatRow = (rows, b) => rows.find((r) => r.boat_number === b);
const exTimesOf = (rows) => [1, 2, 3, 4, 5, 6].map((b) => num(boatRow(rows, b)?.exhibition_time));
const prevIdOf = (raceId) => (Number(raceId.slice(-2)) > 1 ? idOf(raceId, Number(raceId.slice(-2)) - 1) : null);

async function checked(table, query) {
  const { data, error } = await query;
  if (error && NOT_READY.has(error.code)) return { notReady: `${table}: ${error.code}` };
  if (error) throw new Error(`${table} の取得に失敗: ${error.message}`);
  return { data };
}

/** 今日の材料（既定の読み手。試験は client を差し替える）。targets は展示がそろい判定に回すレース、skipped は読まずに外した理由の数 */
export function supabaseIo(client = supabase) {
  let models = null;
  let morningCache = { date: null, rows: new Map() };
  const byIds = (table, select, ids, ...order) =>
    fetchAll(table, select, (q) => order.reduce((x, col) => x.order(col), q.in("race_id", ids)), { client });
  async function readMorning(date, ids) {
    if (morningCache.date !== date) morningCache = { date, rows: new Map() };
    const cached = morningCache.rows;
    const read = (columns, raceIds) =>
      checked("outer_alert_predictions", client.from("outer_alert_predictions").select(columns).in("race_id", raceIds).order("race_id"));
    const held = ids.filter((id) => cached.has(id));
    if (held.length > 0) {
      const res = await read("race_id,generated_at", held);
      if (res.notReady) return res;
      const current = new Map(res.data.map((r) => [r.race_id, r.generated_at]));
      for (const id of held) if (current.get(id) !== cached.get(id).generated_at) cached.delete(id);
    }
    const missing = ids.filter((id) => !cached.has(id));
    let fresh = [];
    if (missing.length > 0) {
      const res = await read("race_id,racer_ids,x_morning,model_version,p_top3_rookie,generated_at", missing);
      if (res.notReady) return res;
      fresh = res.data;
      for (const r of fresh) if (r.x_morning) cached.set(r.race_id, r);
    }
    return { data: [...ids.map((id) => cached.get(id)).filter(Boolean), ...fresh.filter((r) => !r.x_morning)] };
  }
  return {
    async loadDay(date, now) {
      const races = await fetchAll("races", "race_id,race_date,start_time", (q) => q.eq("race_date", date).order("race_id"), { client });
      const day = { morning: [], written: [], races, exh: [], entries: [], conds: [], targets: [], skipped: {} };
      const reasonOf = (r, written) => windowReason({ written, deadline: deadlineMs(r.race_date, r.start_time), now: now.getTime() });
      const noDeadline = races.filter((r) => reasonOf(r, false) === "no_deadline").length;
      if (noDeadline > 0) day.skipped.no_deadline = noDeadline;
      if (!races.some((r) => reasonOf(r, false) === null)) return day;
      // 書いた印は持たずに毎回読む（ほかの起動が書いたレースを計算し直さない）
      const live = await checked("outer_alert_live", client.from("outer_alert_live").select("race_id").eq("race_date", date).order("race_id"));
      if (live.notReady) return live;
      day.written = live.data.map((r) => r.race_id);
      const open = races.filter((r) => reasonOf(r, day.written.includes(r.race_id)) === null).map((r) => r.race_id);
      if (open.length === 0) return day;
      day.exh = await byIds("exhibition_data", "race_id,boat_number,exhibition_time,is_absent", open, "race_id", "boat_number");
      const exhBy = groupBy(day.exh, "race_id");
      const ids = open.filter((id) => exhibitionReady(exTimesOf(exhBy.get(id) ?? [])));
      if (ids.length < open.length) day.skipped.exhibition = open.length - ids.length;
      if (ids.length === 0) return day;
      const morning = await readMorning(date, ids);
      if (morning.notReady) return morning;
      const condIds = [...new Set(ids.flatMap((id) => [id, prevIdOf(id)]).filter(Boolean))];
      const [entries, conds] = await Promise.all([
        byIds("race_entries", "race_id,boat_number,racer_id,is_absent", ids, "race_id", "boat_number"),
        byIds("race_conditions", "race_id,wind_speed,wave_height,wind_direction,weather_observed_at", condIds, "race_id"),
      ]);
      const targets = races.filter((r) => ids.includes(r.race_id));
      return { ...day, morning: morning.data, entries, conds, targets };
    },
    loadModels() {
      models ??= (async () => {
        const prefix = `models/outer_alert_live/${manifest.version}/`;
        const bytes = new Map();
        for (const name of Object.keys(manifest.models)) {
          const { data, error } = await client.storage.from(BUCKET).download(prefix + name);
          if (error || !data) throw new Error(`${BUCKET}/${prefix}${name} を落とせない: ${error?.message ?? "中身が空"}`);
          bytes.set(name, Buffer.from(await data.arrayBuffer()));
        }
        return liveModelsFrom(manifest, (name) => bytes.get(name));
      })().catch((e) => {
        models = null; // 次の起動で読み直す
        throw e;
      });
      return models;
    },
    async insert(row) {
      const { data, error } = await client.from("outer_alert_live").upsert([row], { onConflict: "race_id", ignoreDuplicates: true }).select("race_id");
      if (error) throw new Error(`outer_alert_live の書き込みに失敗: ${error.message}`);
      return data.length;
    },
  };
}

/** 1レースの判定の材料（純関数） */
export function raceState(race, day, now) {
  const by = (rows) => groupBy(rows, "race_id");
  const exh = (day.exhBy ??= by(day.exh)).get(race.race_id) ?? [];
  const ent = (day.entBy ??= by(day.entries)).get(race.race_id) ?? [];
  const prevId = prevIdOf(race.race_id);
  const prev = prevId ? day.races.find((r) => r.race_id === prevId) : null;
  const cond = (id) => day.conds.find((c) => c.race_id === id) ?? null;
  return {
    now: now.getTime(),
    deadline: deadlineMs(race.race_date, race.start_time),
    written: day.written.includes(race.race_id),
    morning: day.morning.find((m) => m.race_id === race.race_id) ?? null,
    racerIds: [1, 2, 3, 4, 5, 6].map((b) => boatRow(ent, b)?.racer_id ?? null),
    absent: [...exh, ...ent].some((r) => r.is_absent),
    exTimes: exTimesOf(exh),
    weather: previousRaceWeather({
      raceDate: race.race_date, venueCode: Number(race.race_id.slice(11, 13)), prevStartTime: prev?.start_time ?? null,
      prevConditions: prev ? cond(prev.race_id) : null, currentConditions: cond(race.race_id),
    }),
  };
}

/** cron の run(ctx)。io は試験で差し替える */
export function createOuterAlertLiveRun(makeIo = supabaseIo) {
  let io = null;
  return async function runOuterAlertLive(ctx) {
    io ??= makeIo();
    const now = ctx.now();
    const date = toJstDate(now);
    const report = { date, mode: ctx.mode, targets: 0, computed: 0, written: 0, reasons: {}, failed: [], late: [] };
    const day = await io.loadDay(date, now);
    if (day.notReady) return { rowsWritten: 0, report: { ...report, not_ready: day.notReady }, body: { ...report, not_ready: day.notReady } };
    report.reasons = { ...day.skipped };
    for (const race of day.targets ?? day.races) {
      if (ctx.shouldStop?.()) {
        report.stopped = true;
        break;
      }
      const s = raceState(race, day, now);
      const d = liveDecision(s);
      if (d.reason !== "already_written" && d.reason !== "window_missed") report.reasons[d.reason] = (report.reasons[d.reason] ?? 0) + 1;
      if (d.act !== "write") continue;
      report.targets += 1;
      try {
        const models = await io.loadModels();
        const late = lateColumns(s.exTimes, d.weather.weather);
        const result = trifectaProbabilities(models, firstStageMatrix(morningMatrix(s.morning.x_morning), s.exTimes, d.weather.weather));
        const row = liveRow({
          raceId: race.race_id, raceDate: race.race_date, racerIds: s.racerIds, result, late, weather: d.weather,
          rookie: s.morning.p_top3_rookie.map((v) => v !== null), morningModelVersion: s.morning.model_version, liveModelVersion: models.version,
        });
        report.computed += 1;
        if (ctx.now().getTime() >= s.deadline) report.late.push(race.race_id); // 書く直前に締切を確かめ直す
        else if (ctx.mode === "live") report.written += await io.insert(row);
      } catch (e) {
        report.failed.push({ race_id: race.race_id, error: String(e.message ?? e) });
      }
    }
    if (report.failed.length > 0 && report.computed === 0)
      throw new Error(`締切前の再予想を1件も書けなかった: ${JSON.stringify(report.failed.slice(0, 3))}`);
    return { rowsWritten: report.written, report, body: report };
  };
}

export const runOuterAlertLive = createOuterAlertLiveRun();
