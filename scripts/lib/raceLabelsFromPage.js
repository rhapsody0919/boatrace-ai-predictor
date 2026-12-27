/**
 * 直前情報のページの札（安定板使用等）を race_conditions.race_labels に足す
 *
 * race_labels は発走60分前の出走表（raceInfoRunForRaces.js）が書くが、安定板の使用は当日の風と波で決まるため、
 * その時点のページに札が無いことがある。展示の取得で読んだ同じページの札を足す（取得は増やさない）。
 */
import { upsertRaceConditions } from "./raceConditionsWriter.js";

/**
 * 既にある札の順を保ち、新しい札だけを後ろに足す。札は消さない
 *
 * @param {string[]|null|undefined} existing NULL=未取得
 * @param {string[]} found ページから読んだ札
 * @returns {string[]}
 */
export function mergeRaceLabels(existing, found) {
  return [...new Set([...(existing ?? []), ...found])];
}

/**
 * ページに札があったレースだけを書く（札が無いページでは、NULL も既存の札も変えない）。
 * 既存の札を読めない時は書かない（上書きで札が消えるため）。失敗は投げず、ログに出す（展示の保存は続ける）。
 *
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {Array<{race: {race_id: string}, detail: {page?: {labels: string[]}}}>} fetched 直前情報の取得の結果
 * @param {boolean} [on] 書くか（shadow と、列が未適用の DB では false）
 */
export async function addRaceLabels(client, fetched, on) {
  if (!on) return;
  const found = new Map(
    fetched
      .filter(({ detail }) => detail.page?.labels.length > 0)
      .map(({ race, detail }) => [race.race_id, detail.page.labels]),
  );
  if (found.size === 0) return;
  try {
    const { data, error } = await client
      .from("race_conditions")
      .select("race_id,race_labels")
      .in("race_id", [...found.keys()]);
    if (error) throw new Error(`札の読み取りに失敗しました: ${error.message}`);
    const existing = new Map(data.map((r) => [r.race_id, r.race_labels]));
    const rows = [...found].map(([raceId, labels]) => ({
      race_id: raceId,
      race_labels: mergeRaceLabels(existing.get(raceId), labels),
    }));
    const result = await upsertRaceConditions(client, rows, {
      label: "race_conditions(直前情報の札)",
    });
    if (result.error) throw result.error;
  } catch (error) {
    console.error(
      `❌ レースの札の更新エラー（${[...found.keys()].join(", ")}。展示データの保存は続ける）: ${error.message}`,
    );
  }
}
