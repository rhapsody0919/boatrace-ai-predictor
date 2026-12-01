/**
 * ST 考察と逃げシミュレーションの基準（st_course_baseline・nige_second_by_course）の元を、facts から数える関数で得る
 * （レーン F の B、マイグレーション 219、docs/design/course-baseline-facts/db-draft.md「書き手の切り替え」）。
 * 関数を呼ぶ前に、本体の期間（2025-12-03〜今日）の race_facts・run_facts が races・race_entries を埋めているかを確かめる。
 * 埋まっていなければ throw して呼ばない（関数は facts だけを読むので、古い表の頃には無かった依存。小さい母数の値を保存しない）。
 * 期間は 094 の今の関数と同じ本体の全期間（219 が era = 'main' に絞る）。進入は entry_course を先に使う（219 の注釈）。
 */
import { checkFactsCoverWindow, checkRunFactsCoverWindow } from "./factsWindowGuard.js";
import { MAIN_TABLES_START } from "./kbArchiveBoundary.js";

export const ST_BASELINE_FN = "compute_st_course_baseline_facts";
export const NIGE_BASELINE_FN = "compute_nige_second_by_course_facts";

/**
 * 「集計結果が0行」は異常（対象データが必ずあるはずのため）。「変更が無くて書き込みが0行」とは別物
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {string} fnName
 */
async function callAggregate(client, fnName) {
  const { data, error } = await client.rpc(fnName);
  if (error) throw new Error(`${fnName} の実行に失敗しました: ${error.message}`);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`${fnName} の集計結果が0行でした（対象データがあるはずなので異常です）`);
  }
  return data;
}

/**
 * 埋まりを確かめてから2本の関数を呼ぶ
 * @param {import("@supabase/supabase-js").SupabaseClient} client 管理者の鍵の client
 * @param {string} today YYYY-MM-DD（JST。facts の Cron が組み立てる最後の日）
 * @returns {Promise<{ stRows: object[], nigeRows: object[] }>}
 */
export async function readCourseBaselines(client, today) {
  await checkFactsCoverWindow(client, MAIN_TABLES_START, today);
  await checkRunFactsCoverWindow(client, MAIN_TABLES_START, today);
  const stRows = await callAggregate(client, ST_BASELINE_FN);
  const nigeRows = await callAggregate(client, NIGE_BASELINE_FN);
  return { stRows, nigeRows };
}
