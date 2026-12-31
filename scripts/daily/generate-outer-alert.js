/**
 * 5号艇・6号艇アラートの朝の値を outer_alert_predictions に書く（docs/design/outer-boats-alert/plan.md §1 の手順4・§4）。
 * predict.py の predictions.json を読み、締切の10分前より先のレースだけを1レース1行で ON CONFLICT DO NOTHING で書く。
 * 見込みの元の値（inputs、FR-4）は同じ置き場の input.json（export.js）の1・5・6号艇から取る（race_entries は後で上書きされうる、db-draft）。
 *
 * - 締切の後は書き換えない: 先に読んで有無を確かめず（1000行で切れて上書きしうる）、ignoreDuplicates で既にある行を残す。07:40 と 08:10 の
 *   2回とも起動し、2回目は1回目に無かったレースだけが入る
 * - 締切は書く直前に races.start_time を読み直す（朝の export の後に時刻が変わりうる）。時刻の無いレースは書かない
 * - 朝の特徴量 x_morning（締切前の出し直しが木を評価する入力。6艇×M2_COLS）は、列がある DB にだけ書く。列が無い（PGRST204・42703）なら、その列だけ除いて書き直す（マイグレーション前の本番でも落ちない）
 * - 行の形（6艇の配列・帯・新人の艇に帯を出さない・3連単120組の和が1）は DB の CHECK と同じ条件をここでも確かめ、合わなければ throw（1行でも混ぜない）
 *   node scripts/daily/generate-outer-alert.js [--date=YYYY-MM-DD] [--dir=<predictions.json の置き場>]
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { isColumnMissingError, stripColumns } from "../lib/optionalColumns.js";
import { getTodayDateJST, parseDateArg, addDaysToDateString } from "../lib/dateUtils.js";

export const LEAD_MINUTES = 10;
const BAND = (b) => b === null || (Number.isInteger(b) && b >= 0 && b <= 2);
const six = (xs) => Array.isArray(xs) && xs.length === 6;

/** 締切（JST の日付と時刻）の epoch ミリ秒。時刻が無ければ NaN */
export const deadlineMs = (date, time) => (time ? Date.parse(`${date}T${time}+09:00`) : NaN);

/** 見込みの元の値（1・5・6号艇の級・勝率・モーター2連率。純関数）。export の入力に無いレースは throw */
export function inputsOf(raceInput, raceId) {
  if (!raceInput) throw new Error(`${raceId}: input.json にレースが無い`);
  const pick = (n) => {
    const b = raceInput.boats.find((x) => x.boat === n);
    return b ? { cls: b.cls, nwr: b.nwr, m2: b.m2 } : null;
  };
  return { 1: pick(1), 5: pick(5), 6: pick(6) };
}

/** 並びの列（null か、上限までの件数の配列。要素の形は縛らない）。DB の CHECK と同じ */
const LIST_LIMITS = Object.freeze({ cond_top: 3 });
/** 取り下げた・書き違えた名（2026-12-09 に推論・画面のセッションと名をそろえた。top_trifecta・trifecta_all は p_trifecta に替えた。trifecta_all は race_odds のオッズの列名とぶつかる） */
const MISNAMED = Object.freeze({ trifecta_top: "p_trifecta", top_trifecta: "p_trifecta", trifecta_all: "p_trifecta", top_winners: "cond_top" });
/** 3連単の組の数と、見込みの和の許す差（推論と合意 2026-12-09） */
const TRIFECTA_N = 120;
const SUM_TOLERANCE = 1e-3;

/** 3連単120組の見込み（[w,j,k] の辞書順）の誤り。長さ・各要素 0〜1・和が1 */
function trifectaAllError(v) {
  if (!Array.isArray(v) || v.length !== TRIFECTA_N) return `p_trifecta が${TRIFECTA_N}要素の配列でない`;
  if (!v.every((p) => Number.isFinite(p) && p >= 0 && p <= 1)) return "p_trifecta に 0〜1 でない要素がある";
  const sum = v.reduce((a, p) => a + p, 0);
  return Math.abs(sum - 1) <= SUM_TOLERANCE ? null : `p_trifecta の和が ${sum} で1でない`;
}

/** 並びの列の誤り。キーの書き違いは黙って null にしない */
function trifectaError(r) {
  const misnamed = Object.entries(MISNAMED).find(([k]) => k in r);
  if (misnamed) return `${misnamed[0]} は ${misnamed[1]} の書き違い（黙って null にしない）`;
  const bad = Object.entries(LIST_LIMITS).find(([k, max]) => {
    const v = r[k] ?? null;
    return v !== null && !(Array.isArray(v) && v.length >= 1 && v.length <= max);
  });
  return bad ? `${bad[0]} が null か1〜${bad[1]}件の配列でない` : null;
}

/** 行の形の誤り（DB の CHECK と同じ条件）。無ければ null（純関数） */
function shapeError(r, raceDate) {
  if (!r.race_id?.startsWith(`${raceDate}-`)) return `日付が ${raceDate} でない`;
  const notSix = ["racer_ids", "p_win", "p_top2", "p_top3", "p_top3_rookie"].find((k) => !six(r[k]));
  if (notSix) return `${notSix} が6要素でない`;
  if (!BAND(r.alert5_band ?? null) || !BAND(r.alert6_band ?? null)) return "帯が 0〜2 か null でない";
  const rookieBand = [5, 6].find((b) => r[`alert${b}_band`] != null && r.p_top3_rookie[b - 1] != null);
  if (rookieBand) return `新人の${rookieBand}号艇に帯がある`;
  return trifectaError(r) ?? trifectaAllError(r.p_trifecta) ?? (typeof r.is_female_race === "boolean" ? null : "is_female_race が真偽でない");
}

export const X_COLUMN = "x_morning";

/** 朝の特徴量 {cols, rows} の誤り（理由の文字）。6行×cols の幅で、要素は有限の数か null（NaN は JSON も jsonb も通らない） */
export function xError(x, cols) {
  if (!Array.isArray(cols) || cols.length === 0) return "m2_cols が無い";
  if (!Array.isArray(x) || x.length !== 6) return "x が6行でない";
  if (!x.every((row) => Array.isArray(row) && row.length === cols.length)) return "x の幅が m2_cols と違う";
  return x.every((row) => row.every((v) => v === null || Number.isFinite(v))) ? null : "x に有限の数でも null でもない要素（NaN・文字等）がある";
}

/**
 * 行に付ける x_morning と、使えなかった理由。x だけが不正でも朝の行（アラート本体）は書く: x_morning は null にして理由を返す。
 * ここだけは「形の違いは throw」の例外（エラーの種類で分ける）。x は締切前の出し直しの補助の入力で、不正でも朝の値は正しく、
 * 1行の x のために朝の全行を落とすと、出し直しより大きな失敗になる。出し直し側は x_morning が null のレースを計算しない
 */
export function xMorningOf(x, cols) {
  const reason = xError(x, cols);
  return reason ? { value: null, reason } : { value: { cols, rows: x }, reason: null };
}

export const OWN_COLUMN = "own_morning";
const wide = (rows, cols, ok) => six(rows) && Array.isArray(cols) && cols.length > 0 && rows.every((r) => Array.isArray(r) && r.length === cols.length && r.every(ok));

/**
 * 本人のコース別の成績 {cols, rows, facts}。形が違えば null（x_morning と同じく、これだけのために朝の行を落とさない）。
 * rows は木に入れた値で丸めない（後で木を当て直して照らす）。facts は画面が使う回数で、0以上の整数
 */
export function ownMorningOf(own) {
  const f = own?.facts;
  const count = (v) => Number.isInteger(v) && v >= 0;
  // base は同じコースの全国・会場・級の回数（任意。あれば3つとも6艇×[走数, 1着, 3着内] と期間がそろう）
  const baseOk = (b) => b.from && b.to && ["all", "venue", "cls"].every((k) => wide(b[k], ["n", "win", "top3"], count));
  const ok = wide(own?.rows, own?.cols, Number.isFinite) && wide(f?.rows, f?.cols, count) && f.from && f.to && (f.base === undefined || (f.base !== null && baseOk(f.base)));
  return ok ? own : null;
}

/** predict.py の1レースを表の行にする。形が違えば throw（純関数） */
export function toRow(r, { raceDate, modelVersion, inputs, cols }) {
  const error = shapeError(r, raceDate);
  if (error) throw new Error(`${r.race_id}: ${error}`);
  return {
    race_id: r.race_id, race_date: raceDate, racer_ids: r.racer_ids, p_win: r.p_win, p_top2: r.p_top2, p_top3: r.p_top3, p_top3_rookie: r.p_top3_rookie,
    // キーは全部明示する（バルク insert でキーの集合がずれると NULL で埋まる）
    is_female_race: r.is_female_race, alert5_band: r.alert5_band ?? null, alert6_band: r.alert6_band ?? null, inputs,
    p_trifecta: r.p_trifecta, cond_top: r.cond_top ?? null, model_version: modelVersion,
    // predict.py が m2_cols を出す版からは、全行にこのキーを明示する（不正な行は null。バルク insert でキーの集合がずれると NULL で埋まる）。出さない古い版では付けない（列の無い DB を叩かない）
    ...(cols ? { [X_COLUMN]: xMorningOf(r.x, cols).value } : {}),
    ...("own" in r ? { [OWN_COLUMN]: ownMorningOf(r.own) } : {}),
  };
}

/**
 * 書く行と、締切が近い・過ぎた・時刻の無いレース（純関数）
 * @param {{ predictions: object, raceInputs: Map<string, object>, startTimes: Map<string, string|null>, nowMs: number }} input raceInputs は input.json の races
 */
export function planWrites({ predictions, raceInputs, startTimes, nowMs }) {
  const { race_date: raceDate, model_version: modelVersion, races, m2_cols: cols } = predictions;
  if (!raceDate || !modelVersion || !Array.isArray(races)) throw new Error("predictions.json に race_date・model_version・races が無い");
  const rows = [];
  const late = [];
  const xInvalid = {};
  let ownInvalid = 0;
  for (const r of races) {
    if (r.own && !ownMorningOf(r.own)) ownInvalid += 1;
    const why = xMorningOf(r.x, cols).reason;
    if (why) xInvalid[why] = (xInvalid[why] ?? 0) + 1;
    const row = toRow(r, { raceDate, modelVersion, inputs: inputsOf(raceInputs.get(r.race_id), r.race_id), cols });
    const ms = deadlineMs(raceDate, startTimes.get(r.race_id) ?? null);
    if (Number.isFinite(ms) && ms - nowMs >= LEAD_MINUTES * 60e3) rows.push(row);
    else late.push(r.race_id);
  }
  return { rows, late, xInvalid, ownInvalid };
}

/** 200行ずつ ignoreDuplicates で書き、新しく入った行数を返す。x_morning・own_morning の列が無い DB では、無い列だけを除いて書き直し、以降も除く */
export async function writeRows(client, rows) {
  let inserted = 0;
  const skip = [];
  for (let i = 0; i < rows.length; i += 200) {
    for (;;) {
      const batch = rows.slice(i, i + 200);
      const { data, error } = await client.from("outer_alert_predictions")
        .upsert(stripColumns(batch, skip), { onConflict: "race_id", ignoreDuplicates: true }).select("race_id");
      if (!error) { inserted += data.length; break; }
      const missing = [X_COLUMN, OWN_COLUMN].find((c) => !skip.includes(c) && isColumnMissingError(error, [c]));
      if (!missing) throw new Error(`outer_alert_predictions の書き込み: ${error.message}`);
      skip.push(missing);
      console.warn(`⚠️ outer_alert_predictions に ${missing} の列が無い（マイグレーション前）。その列を除いて書き直す: ${error.message}`);
    }
  }
  return inserted;
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const date = parseDateArg() || getTodayDateJST();
  const dirArg = process.argv.find((a) => a.startsWith("--dir="));
  const dir = dirArg ? dirArg.slice(6) : path.join("data/ml/outer_alert", date);
  const predictions = JSON.parse(readFileSync(path.join(dir, "predictions.json"), "utf8"));
  const input = JSON.parse(readFileSync(path.join(dir, "input.json"), "utf8"));
  if (predictions.race_date !== date) throw new Error(`predictions.json の日付 ${predictions.race_date} が ${date} でない`);
  const races = await fetchAll("races", "race_id,start_time", (q) => q.gte("race_id", date).lt("race_id", addDaysToDateString(date, 1)).order("race_id"));
  const { rows, late, xInvalid, ownInvalid } = planWrites({
    predictions, raceInputs: new Map(input.races.map((r) => [r.race_id, r])), startTimes: new Map(races.map((r) => [r.race_id, r.start_time])), nowMs: Date.now(),
  });
  const inserted = await writeRows(supabase, rows);
  for (const [why, n] of Object.entries(xInvalid)) console.warn(`⚠️ x_morning を null にした（朝の行は書く）: ${why} ${n}R`);
  if (ownInvalid > 0) console.warn(`⚠️ own_morning を null にした（形が違う。朝の行は書く）: ${ownInvalid}R`);
  console.log(`own_morning: ${rows.filter((r) => r[OWN_COLUMN]).length}/${rows.length}R に付けた`);
  console.log(`${date}: 予測 ${predictions.races.length}R・締切まで${LEAD_MINUTES}分未満で外した ${late.length}R・書く候補 ${rows.length}R・新しく入った ${inserted}R（残りは既にある行）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}
