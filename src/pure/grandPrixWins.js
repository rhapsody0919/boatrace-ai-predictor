/**
 * グランプリの特集の「出場18人のこの1年の優勝」（オーナー 2026-12-04、X の機能紹介の題材）の組み立て（純関数）。
 *
 * 優勝 = 節の優勝戦（race_conditions.race_stage）の1着（race_results.rank1 の艇番の選手）。
 * 優勝戦の判定は節のページ（utils/meetPageModel.js の isFinalStage）と同じ「優勝戦を含み、準優を含まない」。
 * 選手ページの絞り込み（BOA-159）の完全一致にしないのは、Ｗ優勝戦の節の「ツッキー優勝戦」等の接尾を落とさないため。
 * race_stage は 2025-12・2026-01 も K ファイルで埋めてある（docs/design/scraping-vercel-consolidation/backfill-phase1-kb-2026-10.md 6.2、100%）。
 * 1着の同着（rank1 に入らない2艇目）は数えない（優勝戦で起きた記録は無い。目安、根拠なし）。
 */

const pad2 = (n) => String(n).padStart(2, "0");

/** 期間: 終わりの日（JST の今日）の1年前の翌日〜終わりの日 */
export function winsPeriodOf(today) {
  const [y, m, d] = today.split("-").map(Number);
  // 1年前の同じ日（2/29 は前の年の 2/28）の翌日
  const lastDay = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
  const from = new Date(Date.UTC(y - 1, m - 1, Math.min(d, lastDay) + 1));
  return {
    from: `${from.getUTCFullYear()}-${pad2(from.getUTCMonth() + 1)}-${pad2(from.getUTCDate())}`,
    to: today,
  };
}

const norm = (s) => String(s ?? "").normalize("NFKC").replace(/\s+/g, "");

export function isFinalStage(stage) {
  const s = norm(stage);
  return s.includes("優勝戦") && !s.includes("準優");
}

const GRADE_LABEL = { SG: "SG", G1: "G1", G2: "G2", G3: "G3", ippan: "一般" };
// 順延で予定の最終日より後に走る優勝戦も同じ節とみなす日数（utils/meetPageModel.js の SERIES_POSTPONE_TOLERANCE_DAYS と同じ値）
const POSTPONE_DAYS = 3;
const dayNo = (date) => Date.parse(`${date}T00:00:00Z`) / 86400000;

/** その日を含む節（race_series の行）。その日以前に始まったいちばん新しい節が、予定の最終日＋順延の日数の内なら */
function seriesOf(series, venueCode, date) {
  const latest = series
    .filter((s) => s.venue_code === venueCode && s.start_date <= date)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  if (!latest) return null;
  return dayNo(date) - dayNo(latest.end_date) <= POSTPONE_DAYS ? latest : null;
}

/** 1つの優勝の行。格は races、名前は race_title を先に、無ければその日を含む節（race_series）で補う */
function winOf(raceId, race, raceTitle, series) {
  const date = raceId.slice(0, 10);
  const venueCode = race?.venue_code ?? Number(raceId.slice(11, 13));
  const meet = seriesOf(series, venueCode, date);
  const title = raceTitle ?? meet?.title ?? null;
  return {
    raceId,
    date,
    venueCode,
    grade: GRADE_LABEL[race?.race_grade ?? meet?.grade] ?? null,
    title: title ? String(title).normalize("NFKC").trim() : null,
  };
}

/**
 * @param {{racers: Array<{toban: number, name: string}>, entries: Array<{race_id: string, boat_number: number, racer_id: number}>,
 *   conditions: Array<{race_id: string, race_stage: string|null, race_title: string|null}>,
 *   results: Array<{race_id: string, rank1: number|null, race_status?: string|null}>,
 *   races: Array<{race_id: string, venue_code: number, race_grade: string|null}>,
 *   series: Array<{venue_code: number, start_date: string, end_date: string, title: string|null, grade: string|null}>}} input
 * @returns {Array<{toban: number, name: string, wins: Array<{raceId: string, date: string, venueCode: number, grade: string|null, title: string|null}>}>}
 *   racers の順。wins は新しい順。優勝の無い選手も wins を空で返す（行を隠さない）
 */
export function grandPrixWinsOf({ racers, entries, conditions, results, races, series }) {
  const finals = new Set(conditions.filter((c) => isFinalStage(c.race_stage)).map((c) => c.race_id));
  const titleById = new Map(conditions.map((c) => [c.race_id, c.race_title]));
  // 不成立（no_race）は着順が無効。返還（partial_refund）は着順が有効（utils/raceResultUsable.js と同じ）
  const winnerBoat = new Map(
    results
      .filter((r) => r.rank1 != null && r.race_status !== "no_race")
      .map((r) => [r.race_id, r.rank1]),
  );
  const raceById = new Map(races.map((r) => [r.race_id, r]));
  const winsByRacer = new Map();
  for (const e of entries) {
    if (!finals.has(e.race_id) || winnerBoat.get(e.race_id) !== e.boat_number) continue;
    const win = winOf(e.race_id, raceById.get(e.race_id), titleById.get(e.race_id), series);
    winsByRacer.set(e.racer_id, [...(winsByRacer.get(e.racer_id) ?? []), win]);
  }
  return racers.map(({ toban, name }) => ({
    toban,
    name,
    wins: (winsByRacer.get(toban) ?? []).sort((a, b) => b.raceId.localeCompare(a.raceId)),
  }));
}
