/**
 * 直近30走の2連対率ランキングの元の表（racer_recent_form）を毎朝数え直す（api/cron/racer-recent-form.js）。
 * 選手の登録番号の帯100ずつ RPC compute_racer_recent_form（service_role だけ、マイグレーション 239）を直列に呼び、
 * 1選手1行を主キー racer_id で値の変わった行だけ書く。外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。
 * 案と SQL: docs/design/racer-recent-form/db-draft.md。窓・版は読み手と同じ src/pure/racerRecentForm.js の定数を使う。
 * 帯・昨日の結果の歯止めは racer_st_ranking の job（scripts/lib/racerStRankingJob.js）と同じ物を使う。
 */
import { upsertChangedRows } from "./unchangedRows.js";
import { checkRunFactsCoverWindow } from "./factsWindowGuard.js";
import { RANKING_BAND, checkYesterdayResults, racerBands, racerIdRange } from "./racerStRankingJob.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";
import { PREV_DAYS, RECENT_MAX_DAYS, RECENT_RULE_VERSION, RECENT_WINDOW } from "../../src/pure/racerRecentForm.js";

export const RECENT_TABLE = "racer_recent_form";
export const RECENT_RPC = "compute_racer_recent_form";
// RETURNS TABLE も PostgREST の1000行で黙って切れる。1つの帯が届いたら止める
const ROW_CAP = 1000;
// RPC の読み始め: 直近30走の始まりが RECENT_MAX_DAYS 日以内の選手の、その前の PREV_DAYS 日までを読む（15日は余裕）
export const SINCE_DAYS = RECENT_MAX_DAYS + PREV_DAYS + 15;

const INT_KEYS = ["recent_runs", "recent_top2", "recent_course1", "prev_runs", "prev_top2"];
const DATE_KEYS = ["recent_start", "recent_end", "first_run_date"];

/** 表に書く行。全行が同じ列を持つ（キーの揃わない行を混ぜると PostgREST が NULL を書く） */
export function buildRecentRows(parts, { today }) {
  return parts.map((r) => ({
    racer_id: Number(r.racer_id),
    racer_class: r.racer_class ?? null,
    ...Object.fromEntries(INT_KEYS.map((k) => [k, Number(r[k])])),
    ...Object.fromEntries(DATE_KEYS.map((k) => [k, String(r[k]).slice(0, 10)])),
    window_size: RECENT_WINDOW,
    prev_days: PREV_DAYS,
    rule_version: RECENT_RULE_VERSION,
    last_updated: today,
  }));
}

/**
 * 数える前の歯止めと、帯を出すための登録番号の最小・最大。失敗は error の文で返す。
 * run_facts の歯止めは直近 RECENT_MAX_DAYS 日だけ見る（それより前は kb の時代で race_entries が無く、件数がそろわない）
 */
async function prepareWindow(client, { since, until, today, guards }) {
  try {
    await (guards.runFacts ?? checkRunFactsCoverWindow)(client, addDaysIso(today, -RECENT_MAX_DAYS), until);
    await (guards.yesterday ?? checkYesterdayResults)(client, until);
    const [min, max] = await racerIdRange(client, since);
    if (min === null || max === null) return { error: `窓 ${since}〜${until} の run_facts に選手が無い` };
    return { bands: racerBands(min, max, RANKING_BAND) };
  } catch (e) {
    return { error: e.message };
  }
}

/** 帯ごとに直列で RPC を呼んで行を集める。失敗・1000行に届く・時間切れなら、集めかけの行を返さない */
async function collectBands(client, bands, { since, until, shouldStop }) {
  const parts = [];
  for (const [from, to] of bands) {
    // 途中で時間切れなら書かない（半分だけ新しい表にしない。取り直しの起動が全部を数え直す）
    if (shouldStop()) return { stoppedAt: from };
    const { data, error } = await client.rpc(RECENT_RPC, {
      p_racer_from: from,
      p_racer_to: to,
      p_since: since,
      p_until: until,
      p_window: RECENT_WINDOW,
      p_prev_days: PREV_DAYS,
    });
    if (error) return { error: `${RECENT_RPC}(${from}〜${to}) が失敗: ${error.message ?? error}` };
    const rows = data ?? [];
    if (rows.length >= ROW_CAP) return { error: `${RECENT_RPC}(${from}〜${to}) の返りが ${ROW_CAP} 行に届いた（切れている恐れ）` };
    parts.push(...rows);
  }
  return { parts };
}

const UPSERT_OPTIONS = Object.freeze({
  onConflict: "racer_id",
  keyColumns: ["racer_id"],
  // 既定の race_id ではこの表の既存行が読めず、全行の書き込みに倒れる
  chunkColumn: "racer_id",
  chunkSize: 100,
  fullPageRows: 1000,
  failOnFetchError: true,
  ignoreColumns: ["last_updated"],
  label: RECENT_TABLE,
});

/**
 * @param {{client: object, today: string, dryRun: boolean, shouldStop?: () => boolean,
 *   upsert?: typeof upsertChangedRows, log?: (s: string) => void,
 *   guards?: {runFacts?: Function, yesterday?: Function}}} opts
 */
export async function runRacerRecentFormJob({
  client,
  today,
  dryRun,
  shouldStop = () => false,
  upsert = upsertChangedRows,
  log = console.log,
  guards = {},
}) {
  const until = addDaysIso(today, -1);
  const since = addDaysIso(today, -SINCE_DAYS);
  const prep = await prepareWindow(client, { since, until, today, guards });
  if (prep.error) return { outcome: "error", error: prep.error };
  const got = await collectBands(client, prep.bands, { since, until, shouldStop });
  if (got.error) return { outcome: "error", error: got.error };
  if (got.stoppedAt !== undefined) return { outcome: "ok", incomplete: true, rowsWritten: 0, report: { stoppedAt: got.stoppedAt } };
  // 期待は0でない（直近30走のある選手が1人もいないのは取り込みか RPC の誤り）
  if (got.parts.length === 0) {
    return { outcome: "error", error: `窓 ${since}〜${until} で数えた選手が0人` };
  }
  const rows = buildRecentRows(got.parts, { today });
  const res = await upsert(client, RECENT_TABLE, rows, { ...UPSERT_OPTIONS, dryRun });
  if (res.error) return { outcome: "error", error: `${RECENT_TABLE} の書き込みが失敗: ${res.error.message ?? res.error}` };
  const report = { since, until, bands: prep.bands.length, racers: rows.length, written: res.written, total: rows.length };
  log(`${RECENT_TABLE}: ${JSON.stringify(report)}`);
  // 値の変わらない選手は書かない。2回目の書き込みは前日に走った選手の数ほどが正常
  return { outcome: "ok", rowsWritten: res.written, rowsParsed: rows.length, rowsExpected: 1, report };
}
