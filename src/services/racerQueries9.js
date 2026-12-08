// 選手の組の優勝（節の優勝戦の1着）の材料と、出走6艇の新人の札の走数の取得。領域: racer
import { supabase } from "./supabaseClient";
import { FETCH_ALL_BY_IN_ORDER, fetchAllByIn, withCache } from "./core.js";
import { fetchAllPages } from "./fetchAllPages.js";
import { CAREER_START_CODES } from "../pure/raceRookie.js";

const ordered = (query, keys) => keys.reduce((q, k) => q.order(k), query);

/**
 * racerIds の選手の from〜to（YYYY-MM-DD、両端を含む）の優勝戦の材料。組み立ては src/pure/grandPrixWins.js の grandPrixWinsOf。
 * 行の数は1年で出走表が約4,500行（18人）・優勝戦と準優勝戦が数千行なので、どれも .range() のページで読み切る（1000行で切れる）。
 * 失敗は client の throwOnError で例外になり、そのまま上へ（ADR-0069。「優勝なし」にしない）
 * @param {number[]} racerIds
 * @param {string} from
 * @param {string} to
 */
export function getRacersFinalWinRows(racerIds, from, to) {
  return withCache(`racers-final-win-rows-${racerIds.join(",")}-${from}-${to}`, async () => {
    const toId = `${to}-99-99`;
    const [entries, conditions, series] = await Promise.all([
      fetchAllPages((a, b) =>
        ordered(
          supabase.from("race_entries").select("race_id, boat_number, racer_id").in("racer_id", racerIds).gte("race_id", from).lte("race_id", toId),
          FETCH_ALL_BY_IN_ORDER.race_entries,
        ).range(a, b),
      ),
      // 準優勝戦も「優勝戦」を含むので、ここでは広く取り、判定は純関数（isFinalStage）
      fetchAllPages((a, b) =>
        ordered(
          supabase.from("race_conditions").select("race_id, race_stage, race_title").like("race_stage", "%優勝戦%").gte("race_id", from).lte("race_id", toId),
          FETCH_ALL_BY_IN_ORDER.race_conditions,
        ).range(a, b),
      ),
      // 節の名前・格の補い。順延の分だけ前から始まった節も取る（その日以前に始まった節を引くため、1か月前から）
      fetchAllPages((a, b) =>
        ordered(
          supabase.from("race_series").select("venue_code, start_date, end_date, title, grade").gte("start_date", shiftMonth(from, -1)).lte("start_date", to),
          ["venue_code", "start_date"],
        ).range(a, b),
      ),
    ]);
    const finalIds = new Set(conditions.map((c) => c.race_id));
    const raceIds = [...new Set(entries.map((e) => e.race_id))].filter((id) => finalIds.has(id));
    const [results, races] = await Promise.all([
      fetchAllByIn("race_results", "race_id, rank1, race_status", "race_id", raceIds),
      fetchAllByIn("races", "race_id, venue_code, race_grade", "race_id", raceIds),
    ]);
    return { entries, conditions, results, races, series };
  });
}

const shiftMonth = (date, months) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
};

/**
 * 出走6艇の新人の札（docs/design/race-rookie-badge/spec.md）の材料。選手ごとに、レースの日（raceDate）の前日までの
 * 公式の出走の数（count）と最初の出走の日（並べた1行目）を、run_facts（索引 racer_id, race_id）への1回の要求で取る。
 * 新人の判定は src/pure/raceRookie.js の rookieBadgeOf。失敗は意味の分かる文で投げる（呼び手が札を出さない）
 * @param {string[]} racerIds rookieCandidateIds の結果（登録番号 5070 以上だけ、多くて6人）
 * @param {string} raceDate `YYYY-MM-DD`
 * @returns {Promise<Record<string, {firstDate: string|null, starts: number}>>}
 */
export function getRaceRookieStarts(racerIds, raceDate) {
  if (!supabase) throw new Error("Supabase client not initialized");
  if (racerIds.length === 0) return Promise.resolve({});
  return withCache(`race-rookie-starts-v1-${raceDate}|${racerIds.join(",")}`, async () => {
    const pairs = await Promise.all(
      racerIds.map(async (id) => {
        // race_id は日付で始まるので、日付より小さい race_id が前日までの走
        const { data, count, error } = await supabase
          .from("run_facts")
          .select("race_date", { count: "exact" })
          .eq("racer_id", Number(id))
          .lt("race_id", raceDate)
          .in("finish_code", CAREER_START_CODES)
          .order("race_id")
          .limit(1);
        if (error) throw new Error(`run_facts: 選手 ${id} の出走の数の読みの失敗: ${error.message}`);
        if (typeof count !== "number") throw new Error(`run_facts: 選手 ${id} の出走の数が返らない`);
        return [id, { firstDate: data?.[0]?.race_date ?? null, starts: count }];
      }),
    );
    return Object.fromEntries(pairs);
  });
}
