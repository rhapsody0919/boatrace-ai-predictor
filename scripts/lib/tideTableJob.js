/**
 * 気象庁の潮位表（推算）の取り込み（tide_station_daily、docs/design/data-gaps/db-draft.md §2・§5）。共通ラッパ向けハンドラー（api/cron/tide-table.js）。
 *
 * 推算は「地点×年」で1ファイル（約50KB、365か366行）。翌年分は前の年の2月末ごろに公開される（2027年分の最終更新 2026-02-27）。
 * Cron が取るのは今年と翌年だけ。2019〜前年は同じ importStationYear を呼ぶ CLI で取る（ADR-0066:35「過去分は CLI」）。
 *
 * 毎日1回:
 *   1. 今年・翌年の11地点のうち、backfill_progress（source='jma_tide'）が done でない「地点×年」を取る（1起動で最大 MAX_FILES_PER_RUN）
 *   2. 月の1日は今年、2日は翌年の、済みの分も取り直す（気象庁は公開の後もファイルを直しうる。変わった行だけを書く）
 *   3. 404: 翌年なら「未公開」で正常（pending、http_status 404）。今年の 404 は異常（retry）
 *   4. 書式の違い（行の数・地点・年）は構造の変更とみなし、何も書かない（retry、last_error に理由）
 *   5. 行の upsert が済んでから backfill_progress を done にする（逆だと欠けたまま「済み」になる）
 *   6. 11月30日以降に翌年分がそろっていなければ知らせる（last_report.alerts。無いと 1/1 から画面が黙って欠ける）
 *
 * mode: shadow は取得・解析・差分の数えだけ（書かない）。off は何もしない（共通ラッパ）。
 */
import { parseTideLine, toStationDailyRow } from "../../src/pure/tide.js";
import { TIDE_STATIONS, tideTableUrl } from "../../src/data/tideStations.js";
import { upsertChangedRows } from "./unchangedRows.js";

export const TIDE_SOURCE = "jma_tide";
export const MAX_FILES_PER_RUN = 11;
const TABLE = "tide_station_daily";

/** 地点の記号（江戸川と平和島は同じ東京なので11） */
export const STATION_CODES = Object.freeze([...new Set(Object.values(TIDE_STATIONS).map((s) => s.code))]);

/** backfill_progress の単位（212 の CHECK: 先頭10文字が target_date） */
export const unitIdOf = (year, code) => `${year}-01-01|${code}`;

const daysInYear = (y) => ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365);

/**
 * その日に取る「地点×年」（純関数）
 * @param {string} targetDate JST の YYYY-MM-DD
 * @param {Set<string>} doneUnits done の unit_id
 * @returns {{ fetches: { year: number, code: string, refresh: boolean }[], more: boolean }} more は1起動の上限で残した分がある
 */
export function planTideFetches(targetDate, doneUnits) {
  const [y, , d] = targetDate.split("-").map(Number);
  const refreshYear = d === 1 ? y : d === 2 ? y + 1 : null;
  const out = [];
  for (const year of [y, y + 1]) {
    for (const code of STATION_CODES) {
      const done = doneUnits.has(unitIdOf(year, code));
      if (!done || year === refreshYear) out.push({ year, code, refresh: done });
    }
  }
  return { fetches: out.slice(0, MAX_FILES_PER_RUN), more: out.length > MAX_FILES_PER_RUN };
}

/**
 * ファイルの本文 → tide_station_daily の行（純関数）。行の数・地点・年が合わなければ throw
 * @param {string} text
 * @param {{ year: number, code: string }} unit
 */
export function rowsOfTideFile(text, { year, code }) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const parsed = lines.map(parseTideLine);
  if (parsed.length !== daysInYear(year)) throw new Error(`${year}/${code}: 行の数が ${parsed.length}（${daysInYear(year)} のはず）`);
  const bad = parsed.find((p) => p.station !== code || !p.date.startsWith(`${year}-`));
  if (bad) throw new Error(`${year}/${code}: 地点か年が違う行がある（${bad.station} ${bad.date}）`);
  if (new Set(parsed.map((p) => p.date)).size !== parsed.length) throw new Error(`${year}/${code}: 同じ日の行が重なっている`);
  return parsed.map(toStationDailyRow);
}

/**
 * 11月30日以降に翌年分がそろっていない地点（純関数）
 * @returns {string[]} 欠けた地点の記号
 */
export function missingNextYear(targetDate, doneUnits) {
  const [y, m, d] = targetDate.split("-").map(Number);
  if (!(m === 12 || (m === 11 && d >= 30))) return [];
  return STATION_CODES.filter((code) => !doneUnits.has(unitIdOf(y + 1, code)));
}

/** 取り込みの1単位の結果 → backfill_progress の行（純関数） */
export function progressRowOf({ year, code }, result, nowIso) {
  return {
    source: TIDE_SOURCE,
    unit_id: unitIdOf(year, code),
    target_date: `${year}-01-01`,
    status: result.status,
    http_status: result.httpStatus ?? null,
    last_error: result.error ?? null,
    last_attempt_at: nowIso,
  };
}

/**
 * 1つの「地点×年」を取り、書く（Cron と過去分の CLI が共有）。throw しない（結果を返す）
 * @param {{ fetch: (url: string) => Promise<Response>, client: object|null, live: boolean, isCurrentYear: boolean, upsert?: typeof upsertChangedRows }} io
 *   isCurrentYear: 404 を異常（retry）とみなす年（今年と、過去分の CLI の年）。false は翌年で、404 を未公開として扱う。upsert は試験の差し替え
 * @returns {Promise<{ status: string, httpStatus?: number, error?: string, rows?: number, written?: number }>}
 */
export async function importStationYear(unit, { fetch, client, live, isCurrentYear, upsert = upsertChangedRows }) {
  const res = await fetch(tideTableUrl(unit.year, unit.code));
  if (res.status === 404) {
    return isCurrentYear
      ? { status: "retry", httpStatus: 404, error: "今年の推算が 404" }
      : { status: "pending", httpStatus: 404, error: "未公開" };
  }
  if (!res.ok) return { status: "retry", httpStatus: res.status, error: `HTTP ${res.status}` };
  let rows;
  try {
    rows = rowsOfTideFile(await res.text(), unit);
  } catch (e) {
    return { status: "retry", httpStatus: res.status, error: `書式の違い: ${e.message}` };
  }
  if (!live) return { status: "parsed", httpStatus: res.status, rows: rows.length, written: 0 };
  const up = await upsert(client, TABLE, rows, {
    keyColumns: ["station_code", "tide_date"],
    onConflict: "station_code,tide_date",
    chunkColumn: "tide_date",
    chunkSize: 90, // 90日×11地点＝990行。読みの上限 1000 の内
    fullPageRows: 1000,
    failOnFetchError: true,
  });
  if (up.error) return { status: "retry", httpStatus: res.status, error: `書き込みの失敗: ${up.error.message ?? up.error}` };
  return { status: "done", httpStatus: res.status, rows: rows.length, written: up.written };
}

export async function readDoneUnits(client, years) {
  const ids = years.flatMap((y) => STATION_CODES.map((c) => unitIdOf(y, c)));
  const { data, error } = await client.from("backfill_progress").select("unit_id,status").eq("source", TIDE_SOURCE).in("unit_id", ids);
  if (error) throw new Error(`backfill_progress の読みに失敗: ${error.message}`);
  return new Set(data.filter((r) => r.status === "done").map((r) => r.unit_id));
}

export async function writeProgress(client, row) {
  const { error } = await client.from("backfill_progress").upsert(row, { onConflict: "source,unit_id" });
  if (error) throw new Error(`backfill_progress の書き込みに失敗（${row.unit_id}）: ${error.message}`);
}

/** 1起動の結果 → 共通ラッパへの戻り値（純関数）。失敗・上限で残した分・時間切れがあれば incomplete（補足の起動でもう一度回す） */
export function jobResult(targetDate, results, doneUnits, leftOver) {
  const year = Number(targetDate.slice(0, 4));
  const missing = missingNextYear(targetDate, doneUnits);
  const failed = results.filter((r) => r.status === "retry");
  const alerts = missing.length > 0
    ? [{ key: `tide_next_year:${year + 1}`, text: `潮位表（気象庁の推算）の ${year + 1} 年分が、${missing.length} 地点でまだ取り込めていません（${missing.join("・")}）。気象庁の公開を確かめてください。無いと 1/1 から出走表の潮位が欠けます` }]
    : [];
  return {
    rowsWritten: results.reduce((s, r) => s + (r.written ?? 0), 0),
    rowsParsed: results.reduce((s, r) => s + (r.rows ?? 0), 0),
    ...(failed.length > 0 || leftOver ? { incomplete: true } : {}),
    report: {
      status: failed.length > 0 ? "partial" : "ok",
      results: results.map(({ year: y, code, refresh, status, httpStatus, error, written }) => ({ y, code, refresh, status, httpStatus, error, written })),
      ...(alerts.length > 0 ? { alerts } : {}),
    },
  };
}

/**
 * @param {Object} ctx 共通ラッパの文脈（targetDate・mode・politeFetch・client・shouldStop・now）
 * @param {{ upsert?: typeof upsertChangedRows }} [options] 試験の差し替え
 */
export async function runTideTableJob(ctx, { upsert = upsertChangedRows } = {}) {
  const year = Number(ctx.targetDate.slice(0, 4));
  const live = ctx.mode === "live";
  const doneUnits = await readDoneUnits(ctx.client, [year, year + 1]);
  const results = [];
  const { fetches, more } = planTideFetches(ctx.targetDate, doneUnits);
  let stopped = false;
  for (const unit of fetches) {
    if (ctx.shouldStop?.()) { stopped = true; break; }
    const r = await importStationYear(unit, { fetch: ctx.politeFetch, client: ctx.client, live, isCurrentYear: unit.year === year, upsert });
    // done は行の upsert の後だけ。refresh で取り直しに失敗したときは done を戻さない（行は前の取り込みのまま正しい）
    if (live && r.status !== "parsed" && !(unit.refresh && r.status !== "done")) await writeProgress(ctx.client, progressRowOf(unit, r, ctx.now().toISOString()));
    if (r.status === "done") doneUnits.add(unitIdOf(unit.year, unit.code));
    results.push({ ...unit, ...r });
  }
  return jobResult(ctx.targetDate, results, doneUnits, more || stopped);
}
