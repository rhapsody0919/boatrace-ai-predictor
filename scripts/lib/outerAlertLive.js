/**
 * 締切前の再予想（5・6号艇アラート、ADR-0117）の Vercel Cron の本体。2分ごとに今日のレースを見て、6艇の展示がそろい
 * R−1 の気象が来た（か待ちの期限を過ぎた）レースの木を評価し、outer_alert_live に1回だけ書く（ON CONFLICT DO NOTHING）。
 * 判定と行は src/pure/outerAlertLiveDecide.js、木の評価は outerAlertLiveTrifecta.js。画面はまだ読まない（書くだけ）。
 * モード（scrape_job_state の job='outer_alert_live'）: off は何もしない、shadow は計算だけ、live は書く。
 * x_morning の列か outer_alert_live の表がまだ無い DB（マイグレーション 243 の前）では、何も書かず not_ready を返す。
 */
import { fetchAll, supabase } from "./supabaseClient.js";
import { liveModelsFrom } from "./outerAlertLiveModels.js";
import manifest from "../ml/outer_alert/live-manifest.json" with { type: "json" };
import { firstStageMatrix, lateColumns } from "../../src/pure/outerAlertLiveFeatures.js";
import { trifectaProbabilities } from "../../src/pure/outerAlertLiveTrifecta.js";
import { deadlineMs, liveDecision, liveRow, morningMatrix, previousRaceWeather } from "../../src/pure/outerAlertLiveDecide.js";

const BUCKET = "poirot";
/** 列・表が無いときの PostgREST・Postgres のエラーの種類（マイグレーション前は書かずに待つ。ほかのエラーは throw） */
const NOT_READY = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);

const toJstDate = (d) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const idOf = (raceId, rn) => `${raceId.slice(0, -2)}${String(rn).padStart(2, "0")}`;
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const groupBy = (rows, key) => rows.reduce((m, r) => m.set(r[key], [...(m.get(r[key]) ?? []), r]), new Map());

async function small(client, table, select, date) {
  const { data, error } = await client.from(table).select(select).eq("race_date", date).order("race_id");
  if (error && NOT_READY.has(error.code)) return { notReady: `${table}: ${error.code}` };
  if (error) throw new Error(`${table} の取得に失敗: ${error.message}`);
  return { data };
}

/** 今日の材料（既定の読み手。試験は差し替える） */
export function supabaseIo(client = supabase) {
  let models = null;
  return {
    async loadDay(date) {
      const morning = await small(client, "outer_alert_predictions", "race_id,racer_ids,x_morning,model_version,p_top3_rookie", date);
      if (morning.notReady) return morning;
      const live = await small(client, "outer_alert_live", "race_id", date);
      if (live.notReady) return live;
      const like = (q) => q.like("race_id", `${date}-%`);
      const [races, exh, entries, conds] = await Promise.all([
        fetchAll("races", "race_id,race_date,start_time", (q) => q.eq("race_date", date).order("race_id"), { client }),
        fetchAll("exhibition_data", "race_id,boat_number,exhibition_time,is_absent", (q) => like(q).order("race_id").order("boat_number"), { client }),
        fetchAll("race_entries", "race_id,boat_number,racer_id,is_absent", (q) => like(q).order("race_id").order("boat_number"), { client }),
        fetchAll("race_conditions", "race_id,wind_speed,wave_height,wind_direction,weather_observed_at", (q) => like(q).order("race_id"), { client }),
      ]);
      return { morning: morning.data, written: live.data.map((r) => r.race_id), races, exh, entries, conds };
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
  const boat = (rows, b) => rows.find((r) => r.boat_number === b);
  const rn = Number(race.race_id.slice(-2));
  const prev = rn > 1 ? day.races.find((r) => r.race_id === idOf(race.race_id, rn - 1)) : null;
  const cond = (id) => day.conds.find((c) => c.race_id === id) ?? null;
  return {
    now: now.getTime(),
    deadline: deadlineMs(race.race_date, race.start_time),
    written: day.written.includes(race.race_id),
    morning: day.morning.find((m) => m.race_id === race.race_id) ?? null,
    racerIds: [1, 2, 3, 4, 5, 6].map((b) => boat(ent, b)?.racer_id ?? null),
    absent: [...exh, ...ent].some((r) => r.is_absent),
    exTimes: [1, 2, 3, 4, 5, 6].map((b) => num(boat(exh, b)?.exhibition_time)),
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
    const day = await io.loadDay(date);
    if (day.notReady) return { rowsWritten: 0, report: { ...report, not_ready: day.notReady }, body: { ...report, not_ready: day.notReady } };
    for (const race of day.races) {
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
