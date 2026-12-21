/**
 * 5号艇・6号艇アラートの朝の入力（docs/design/outer-boats-alert/plan.md §1 の手順2・§2）。今日の出走表と、
 * 出る選手の履歴の集計（RPC outer_alert_racer_history）を1つの JSON にし、predict.py に渡す。読むだけで書かない。
 *
 * - レースの格・段・日目・女子戦は race_facts の main の Cron と同じ部品（mainJobDeps・buildMainWindowRows）で今日の分を組み立てる。
 *   race_facts の今日の行は朝に欠けうるため、表を読まずに同じ関数を通す（plan §2）
 * - 日目が無いレースは deriveSeriesDay（loadSeriesDayByVenue）で補う。それでも無ければ null（predict.py が NaN）
 * - 艇の値は変換しない（級の数・0 の扱いは predict.py が研究の features.py と同じ関数で行う）
 * - RPC は選手10人ずつ（service_role も PostgREST では8秒で切られる。db-draft の RPC の注）。2026-12-10 の手の起動で 100人・25人とも
 *   statement timeout で落ちた（25人は 8,276 ms、本体の EXPLAIN で 5,546 ms・read 約5.5万ページ）。回ごとの ms をログに出す。時間切れは半分に割って呼ぶ（callInChunks）。ほかの失敗は throw し、08:10 の回で取り直す
 * - RPC の monthly には今日の月（途中の月）も入る。窓は前月末までなので predict.py が使わない
 *   node scripts/ml/outer_alert/export.js [--date=YYYY-MM-DD] [--dir=<出力の置き場>]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../../lib/supabaseClient.js";
import { getTodayDateJST, parseDateArg, addDaysToDateString } from "../../lib/dateUtils.js";
import { mainJobDeps, buildMainWindowRows, judgeRangeOf } from "../../lib/raceFactsMainJob.js";
import { overrideMapsOf } from "../../lib/raceFactsKbJob.js";
import { loadSeriesDayByVenue } from "../../lib/raceSeriesLookup.js";

/** 新人の登録番号の線（plan §2。成長モデルの定義、manifest と同じ値） */
export const ROOKIE_MIN = 5069;
export const RPC_CHUNK = 10;
const ENTRY_COLUMNS = "race_id,boat_number,racer_id,grade,win_rate,local_win_rate,motor_2rate,age,branch";

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

/** 配列を size ずつに分ける */
export const chunksOf = (xs, size) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, (i + 1) * size));

/**
 * 今日のレースの入力（純関数）。raceRows は buildMainWindowRows の race_facts の形の行、entries は race_entries の行
 * 支部は race_entries.branch（出走表の取得 race_info が発走60分前に書く）を優先し、無ければ branchById（racer_profiles.branch。新しい選手の
 * 行を作るときと fan の手の流し込みでだけ書かれ、毎日の cron では直らない。移籍は年に0〜2人で、12/11 の出走表と 936/936 一致）で埋める。朝 07:40・08:10 はほとんどのレースが取得の前で、race_entries.branch がほぼ空（12/11 の
 * 07:40 の回で埋まり 0.6%）。翌日に組み直す値は race_entries.branch が入った後なので、埋めないと home が朝と翌日で食い違う（plan §9 の公開の条件）
 * @param {{ raceRows: object[], entries: object[], deadlines: Map<string, string|null>, seriesDayByVenue: Map<number, number>, branchById?: Map<number, string> }} input
 */
export function buildRaceInputs({ raceRows, entries, deadlines, seriesDayByVenue, branchById = new Map() }) {
  const boatsOf = new Map();
  for (const e of entries) {
    if (e.racer_id == null) continue; // 選手の無い枠は艇に数えない（6艇そろうかは predict.py の関門）
    boatsOf.set(e.race_id, [...(boatsOf.get(e.race_id) ?? []), {
      boat: e.boat_number, rid: e.racer_id, cls: e.grade ?? null, nwr: num(e.win_rate), lwr: num(e.local_win_rate),
      m2: num(e.motor_2rate), age: num(e.age), branch: e.branch || branchById.get(e.racer_id) || null,
    }]);
  }
  return raceRows
    .map((f) => ({
      race_id: f.race_id, v: f.venue_code, rn: f.race_number, grade: f.race_grade, sd: f.series_day ?? seriesDayByVenue.get(f.venue_code) ?? null,
      stage_raw: f.stage_raw, field_gender: f.field_gender, deadline: deadlines.get(f.race_id) ?? null,
      boats: (boatsOf.get(f.race_id) ?? []).sort((a, b) => a.boat - b.boat),
    }))
    .sort((a, b) => (a.race_id < b.race_id ? -1 : 1));
}

const NUMERIC = {
  monthly: ["out_n", "out_in", "fin_n", "pts"], course: ["n", "w1", "t3", "fl", "st_n", "st_sum"], recent: ["pos"], rookie_runs: ["pos"], st_all: ["st_n", "st_sum"],
};

/** RPC の返り（RPC_CHUNK 人ずつ）を1つにし、集計の値を数にそろえる（純関数。bigint・numeric は文字で来うる） */
export function mergeHistory(parts) {
  const out = { first: {}, monthly: [], course: [], recent: [], rookie_runs: [], st_all: [] };
  for (const p of parts) {
    if (!p || typeof p !== "object" || !p.first) throw new Error(`RPC の返りの形が違う: ${String(JSON.stringify(p)).slice(0, 200)}`);
    Object.assign(out.first, p.first);
    for (const [key, cols] of Object.entries(NUMERIC)) {
      if (!Array.isArray(p[key])) throw new Error(`RPC の返りに ${key} の配列が無い`);
      out[key].push(...p[key].map((row) => ({ ...row, ...Object.fromEntries(cols.map((c) => [c, num(row[c])])) })));
    }
  }
  return out;
}

const isTimeout = (error) => /statement timeout|canceling statement/i.test(error?.message ?? "");

/**
 * 組（ids）ごとに call を呼ぶ。時間切れ（statement_timeout）なら半分に割って呼ぶ（同じ組の呼び直しはしない。25人の本体は温めた直後も
 * read が約5万ページで共有の buffer に収まらず、2回目も速くならない。claude_ro の EXPLAIN、2026-12-10）。1人で切れたら throw
 * （朝のジョブを赤にして 08:10 の回で取り直す、plan §1）。時間切れ以外の失敗はそのまま throw
 */
export async function callInChunks(groups, call) {
  const parts = [];
  const log = [];
  const queue = [...groups];
  while (queue.length > 0) {
    const ids = queue.shift();
    const t0 = Date.now();
    const { data, error } = await call(ids);
    const took = Date.now() - t0;
    if (error && isTimeout(error) && ids.length > 1) {
      const half = Math.ceil(ids.length / 2);
      queue.unshift(ids.slice(0, half), ids.slice(half));
      log.push(`${ids.length}人 ${took}（時間切れ、割る）`);
      continue;
    }
    if (error) throw new Error(`outer_alert_racer_history（${ids.length}人、${took} ms）: ${error.message}`);
    log.push(`${ids.length}人 ${took}`);
    parts.push(data);
  }
  return { parts, log };
}

async function rpcHistory(client, racerIds, date) {
  const { parts, log } = await callInChunks(chunksOf(racerIds, RPC_CHUNK), (ids) =>
    client.rpc("outer_alert_racer_history", { p_racer_ids: ids, p_before: date, p_rookie_min: ROOKIE_MIN }),
  );
  console.log(`RPC ${log.length}回の ms: ${log.join("・")}（8秒の上限の見張り、db-draft）`);
  return mergeHistory(parts);
}

/** racer_profiles の支部（選手ごと）。.in() は1000行の上限と URL の長さを避けて200人ずつ */
async function profileBranches(client, racerIds) {
  const out = new Map();
  for (const ids of chunksOf([...new Set(racerIds)], 200)) {
    const rows = await fetchAll("racer_profiles", "racer_id,branch", (q) => q.in("racer_id", ids).order("racer_id"), { client });
    for (const r of rows) if (r.branch) out.set(r.racer_id, r.branch);
  }
  return out;
}

/** 前日の race_facts の行数と has_result の数（日の関門。前日の結果が入っていない朝を値の固定から外す、plan §9） */
async function prevDay(client, date) {
  const prev = addDaysToDateString(date, -1);
  const rows = await fetchAll("race_facts", "race_id,has_result", (q) => q.gte("race_id", prev).lt("race_id", date).order("race_id"), { client });
  return { date: prev, races: rows.length, has_result: rows.filter((r) => r.has_result).length };
}

export async function exportInputs({ client, date }) {
  const deps = mainJobDeps(client, { dryRun: true });
  const range = { from: date, to: addDaysToDateString(date, 1) };
  const [window, overrides, sexById, seriesDayByVenue, entries] = await Promise.all([
    deps.fetchWindow(range),
    deps.loadOverrides(judgeRangeOf(range, date)),
    deps.loadRacerSex(),
    loadSeriesDayByVenue(date, { client }),
    fetchAll("race_entries", ENTRY_COLUMNS, (q) => q.gte("race_id", range.from).lt("race_id", range.to).order("race_id").order("boat_number"), { client }),
  ]);
  const { grades, kinds, official } = overrideMapsOf(overrides);
  const { raceRows } = buildMainWindowRows(window, grades, kinds, sexById, official);
  const deadlines = new Map(window.races.map((r) => [r.race_id, r.start_time ?? null]));
  const branchById = await profileBranches(client, entries.filter((e) => e.racer_id != null && !e.branch).map((e) => e.racer_id));
  const races = buildRaceInputs({ raceRows, entries, deadlines, seriesDayByVenue, branchById });
  const seated = entries.filter((e) => e.racer_id != null);
  const filled = seated.filter((e) => !e.branch && branchById.has(e.racer_id)).length;
  console.log(`支部: 出走表 ${seated.filter((e) => e.branch).length}艇・選手の表で埋めた ${filled}艇・無し ${seated.length - seated.filter((e) => e.branch).length - filled}艇`);
  const racerIds = [...new Set(races.flatMap((r) => r.boats.map((b) => b.rid)))].sort((a, b) => a - b);
  return {
    race_date: date, exported_at: new Date().toISOString(), races,
    history: await rpcHistory(client, racerIds, date), prev_day: await prevDay(client, date), params: { rookie_min: ROOKIE_MIN },
  };
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const date = parseDateArg() || getTodayDateJST();
  const dirArg = process.argv.find((a) => a.startsWith("--dir="));
  const dir = dirArg ? dirArg.slice(6) : path.join("data/ml/outer_alert", date);
  const input = await exportInputs({ client: supabase, date });
  if (input.races.length === 0) throw new Error(`${date} のレースが0件（出走表が未取得か、開催が無い）`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "input.json"), JSON.stringify(input));
  const six = input.races.filter((r) => r.boats.length === 6).length;
  console.log(`${date}: ${input.races.length}R（6艇そろう ${six}R）・選手 ${Object.keys(input.history.first).length}人・前日 ${input.prev_day.has_result}/${input.prev_day.races}R → ${dir}/input.json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}
