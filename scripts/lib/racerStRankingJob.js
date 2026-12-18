/**
 * スタートの速さランキングの元の表（racer_st_ranking）を毎朝数え直す（api/cron/racer-st-ranking.js）。
 * 選手の登録番号の帯100ずつ RPC compute_racer_st_ranking（service_role だけ）を直列に呼び、1選手1行を
 * 主キー racer_id で値の変わった行だけ書く。外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。
 * 案と SQL: docs/design/racer-st-ranking/db-draft.md（system-architect の審査 2026-12-10）。
 * 窓・載せる線・数え方の版は読み手と同じ src/pure/racerStRanking.js の定数を使う。
 */
import { upsertChangedRows } from "./unchangedRows.js";
import { checkRunFactsCoverWindow } from "./factsWindowGuard.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";
import {
  RANKING_MAX_DAYS,
  RANKING_RULE_VERSION,
  RANKING_WINDOW,
} from "../../src/pure/racerStRanking.js";

export const RANKING_TABLE = "racer_st_ranking";
export const RANKING_RPC = "compute_racer_st_ranking";
// 8秒の打ち切り（authenticator）を避ける帯の幅。一番人の多い帯 4400〜4499 で 394ms（claude_ro、2026-12-10）
export const RANKING_BAND = 100;
// RETURNS TABLE も PostgREST の1000行で黙って切れる。1つの帯が届いたら止める
const ROW_CAP = 1000;

const INT_KEYS = ["window_runs", "ranked_runs", "top_count", "rank_sum", "rel_runs", "course1_runs"];
const NUM_KEYS = ["st_sum", "st_sumsq", "rel_sum", "rel_sumsq"];

/** 登録番号の [min, max] を、幅 size の帯（100 の倍数で始まる）に分ける */
export function racerBands(min, max, size = RANKING_BAND) {
  const bands = [];
  for (let from = Math.floor(min / size) * size; from <= max; from += size) {
    bands.push([from, from + size - 1]);
  }
  return bands;
}

/** 表に書く行。全行が同じ列を持つ（キーの揃わない行を混ぜると PostgREST が NULL を書く） */
export function buildRankingRows(parts, { today }) {
  return parts.map((r) => ({
    racer_id: Number(r.racer_id),
    racer_class: r.racer_class ?? null,
    ...Object.fromEntries(INT_KEYS.map((k) => [k, Number(r[k])])),
    ...Object.fromEntries(NUM_KEYS.map((k) => [k, Number(r[k])])),
    window_start: String(r.window_start).slice(0, 10),
    window_end: String(r.window_end).slice(0, 10),
    window_size: RANKING_WINDOW,
    rule_version: RANKING_RULE_VERSION,
    last_updated: today,
  }));
}

/**
 * 昨日の結果が race_facts に入りきっているか。race_facts_main が止まると、昨日の行は ST・着が空のまま件数だけそろい、
 * 昨日のレースが黙って窓から落ちる（system-architect 2026-12-10）。足りなければ throw
 */
export async function checkYesterdayResults(client, day) {
  const countOf = async (table, filter) => {
    const { count, error } = await filter(
      client.from(table).select("race_id", { count: "exact", head: true }).gte("race_id", day).lt("race_id", `${day}-99`),
    );
    if (error) throw new Error(`${table} の ${day} の件数: ${error.message}`);
    return count;
  };
  const results = await countOf("race_results", (q) => q.not("rank1", "is", null));
  const facts = await countOf("race_facts", (q) => q.eq("has_result", true));
  if (!Number.isInteger(results) || !Number.isInteger(facts) || facts < results) {
    throw new Error(
      `race_facts の ${day} の結果が足りない（race_results ${results} 件・race_facts の has_result ${facts} 件）。race_facts_main の Cron を確かめる`,
    );
  }
}

/** 窓の run_facts の登録番号の最小・最大（帯を直書きしない） */
export async function racerIdRange(client, since) {
  const edge = async (ascending) => {
    const { data, error } = await client
      .from("run_facts")
      .select("racer_id")
      .gte("race_id", since)
      .not("racer_id", "is", null)
      .order("racer_id", { ascending })
      .limit(1);
    if (error) throw new Error(`run_facts の登録番号の${ascending ? "最小" : "最大"}: ${error.message}`);
    return data?.[0]?.racer_id ?? null;
  };
  return [await edge(true), await edge(false)];
}

/** 数える前の歯止めと、帯を出すための登録番号の最小・最大。失敗は error の文で返す */
async function prepareWindow(client, { since, until, guards }) {
  try {
    await (guards.runFacts ?? checkRunFactsCoverWindow)(client, since, until);
    await (guards.yesterday ?? checkYesterdayResults)(client, until);
    const [min, max] = await racerIdRange(client, since);
    if (min === null || max === null) return { error: `窓 ${since}〜${until} の run_facts に選手が無い` };
    return { bands: racerBands(min, max) };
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
    const { data, error } = await client.rpc(RANKING_RPC, {
      p_racer_from: from,
      p_racer_to: to,
      p_since: since,
      p_until: until,
      p_window: RANKING_WINDOW,
    });
    if (error) return { error: `${RANKING_RPC}(${from}〜${to}) が失敗: ${error.message ?? error}` };
    const rows = data ?? [];
    if (rows.length >= ROW_CAP) return { error: `${RANKING_RPC}(${from}〜${to}) の返りが ${ROW_CAP} 行に届いた（切れている恐れ）` };
    parts.push(...rows);
  }
  return { parts };
}

const UPSERT_OPTIONS = Object.freeze({
  onConflict: "racer_id",
  keyColumns: ["racer_id"],
  // 既定の race_id ではこの表の既存行が読めず、全行の書き込みに倒れる（system-architect 2026-12-10）
  chunkColumn: "racer_id",
  chunkSize: 100,
  fullPageRows: 1000,
  failOnFetchError: true,
  ignoreColumns: ["last_updated"],
  label: RANKING_TABLE,
});

/**
 * @param {{client: object, today: string, dryRun: boolean, shouldStop?: () => boolean,
 *   upsert?: typeof upsertChangedRows, log?: (s: string) => void,
 *   guards?: {runFacts?: Function, yesterday?: Function}}} opts
 */
export async function runRacerStRankingJob({
  client,
  today,
  dryRun,
  shouldStop = () => false,
  upsert = upsertChangedRows,
  log = console.log,
  guards = {},
}) {
  const until = addDaysIso(today, -1);
  const since = addDaysIso(today, -RANKING_MAX_DAYS);
  const prep = await prepareWindow(client, { since, until, guards });
  if (prep.error) return { outcome: "error", error: prep.error };
  const got = await collectBands(client, prep.bands, { since, until, shouldStop });
  if (got.error) return { outcome: "error", error: got.error };
  if (got.stoppedAt !== undefined) return { outcome: "ok", incomplete: true, rowsWritten: 0, report: { stoppedAt: got.stoppedAt } };
  const ranked = got.parts.reduce((a, r) => a + Number(r.ranked_runs ?? 0), 0);
  // 期待は0でない（窓に順位の付いた走が無いのは取り込みか RPC の誤り）
  if (got.parts.length === 0 || ranked === 0) {
    return { outcome: "error", error: `窓 ${since}〜${until} で数えた選手 ${got.parts.length}・順位の付いた走 ${ranked}` };
  }
  const rows = buildRankingRows(got.parts, { today });
  const res = await upsert(client, RANKING_TABLE, rows, { ...UPSERT_OPTIONS, dryRun });
  if (res.error) return { outcome: "error", error: `${RANKING_TABLE} の書き込みが失敗: ${res.error.message ?? res.error}` };
  const report = { since, until, bands: prep.bands.length, racers: rows.length, ranked, written: res.written, total: rows.length };
  log(`${RANKING_TABLE}: ${JSON.stringify(report)}`);
  // 値の変わらない選手は書かない。2回目の書き込みは前日に走った選手の数ほどが正常
  return { outcome: "ok", rowsWritten: res.written, rowsParsed: rows.length, rowsExpected: 1, report };
}
