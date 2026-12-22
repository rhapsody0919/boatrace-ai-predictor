/**
 * /my の「この1週間に水神祭を迎えた新人」の取得（領域: racer）。
 * 材料は rookie_milestones の first_win（朝のジョブが書く。scripts/daily/generate-rookie-daily.js）。画面（anon）から読める。
 * 組み立ては src/pure/suijinsai.js。読み取りの失敗は投げる（「いない」と取り違えない）。
 */
import { supabase } from "./supabaseClient";
import { fetchAllByIn, withCache } from "./core.js";
import { normalizeRacerName } from "../utils/digestMetrics.js";
import { buildSuijinsaiRows, suijinsaiWindow } from "../pure/suijinsai.js";

// 1週間の初1着は多くて数十人。1000行に届いたら切れている恐れ（Supabase は既定で1000行で黙って切る）
const ROW_CAP = 1000;
const MILESTONE_COLUMNS = "racer_id, achieved_on, race_id";
const RESULT_COLUMNS =
  "race_id, rank1, winning_technique, actual_course_1, actual_course_2, actual_course_3, actual_course_4, actual_course_5, actual_course_6";

function assertNotCut(rows, what) {
  if (rows.length >= ROW_CAP) throw new Error(`${what} が ${ROW_CAP} 行に届いた（切れている恐れ）`);
  return rows;
}

async function fetchWeek(from, to) {
  const { data } = await supabase
    .from("rookie_milestones")
    .select(MILESTONE_COLUMNS)
    .eq("kind", "first_win")
    .gte("achieved_on", from)
    .lte("achieved_on", to)
    .order("achieved_on", { ascending: false })
    .order("race_id");
  return assertNotCut(data ?? [], `rookie_milestones(${from}〜${to})`);
}

/** 窓より前の、いちばん最近の初1着（窓が空の週に1人だけ出す） */
async function fetchLatestBefore(from) {
  const { data } = await supabase
    .from("rookie_milestones")
    .select(MILESTONE_COLUMNS)
    .eq("kind", "first_win")
    .lt("achieved_on", from)
    .order("achieved_on", { ascending: false })
    .order("race_id", { ascending: false })
    .limit(1);
  return data ?? [];
}

async function buildRows(milestones) {
  if (milestones.length === 0) return [];
  const raceIds = [...new Set(milestones.map((m) => m.race_id))];
  const racerIds = [...new Set(milestones.map((m) => m.racer_id))];
  const [raceRows, entryRows, resultRows, profileRes] = await Promise.all([
    fetchAllByIn("races", "race_id, venue_code, race_number", "race_id", raceIds),
    fetchAllByIn("race_entries", "race_id, boat_number, racer_id, player_name", "race_id", raceIds),
    fetchAllByIn("race_results", RESULT_COLUMNS, "race_id", raceIds),
    supabase.from("racer_profiles").select("racer_id, name, branch, registration_period").in("racer_id", racerIds),
  ]);
  const profileRows = assertNotCut(profileRes.data ?? [], "racer_profiles");
  const entries = new Map();
  for (const e of entryRows) {
    if (!entries.has(e.race_id)) entries.set(e.race_id, []);
    entries.get(e.race_id).push({ ...e, player_name: normalizeRacerName(e.player_name) });
  }
  return buildSuijinsaiRows(milestones, {
    races: new Map(raceRows.map((r) => [r.race_id, r])),
    entries,
    results: new Map(resultRows.map((r) => [r.race_id, r])),
    profiles: new Map(profileRows.map((p) => [p.racer_id, { ...p, name: normalizeRacerName(p.name) }])),
  });
}

/**
 * @param {string} today JST の YYYY-MM-DD
 * @returns {Promise<{window: {from: string, to: string}, rows: object[], latest: object|null}>}
 *   rows: 窓（昨日までの7日）の初1着。latest: rows が空のときだけ、窓より前のいちばん最近の1人（無ければ null）
 */
export function getSuijinsaiWeek(today) {
  return withCache(
    `suijinsai-week-${today}`,
    async () => {
      const window = suijinsaiWindow(today);
      const week = await fetchWeek(window.from, window.to);
      if (week.length > 0) return { window, rows: await buildRows(week), latest: null };
      const [latest] = await buildRows(await fetchLatestBefore(window.from));
      return { window, rows: [], latest: latest ?? null };
    },
    30 * 60 * 1000,
  );
}
