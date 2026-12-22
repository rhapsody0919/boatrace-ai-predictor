/**
 * /my の「この1週間に水神祭を迎えた新人」の材料の組み立て（純関数。読み書きはしない）。
 * 水神祭は公式の用語ではなく、ここでは「デビュー後の初1着」（公式の着順が1）を指す。判定は朝のジョブが書く
 * rookie_milestones の kind='first_win'（登番 > 5069、最初の走から730日以内。scripts/lib/rookieMilestones.js）をそのまま使う。
 * 結果の反映は翌朝なので、窓は「昨日まで」の7日。何走目かは公式の出走回数とそろえるまで出さない（走の数え方が報道とずれる）。
 */
export const SUIJINSAI_DAYS = 7;

const DAY_MS = 86400e3;
const shiftDay = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** 朝のジョブ（JST 07:40・08:10）が昨日の結果を書き終える前は、窓の基準の日を1日戻す（夜中に「昨日まで」と出して昨日の分が無い、を避ける） */
export function suijinsaiAsOf(today, hhmm) {
  return hhmm < "09:00" ? shiftDay(today, -1) : today;
}

/** 今日（JST の YYYY-MM-DD）から、昨日までの7日の窓 [from, to] */
export function suijinsaiWindow(today) {
  const to = shiftDay(today, -1);
  return { from: shiftDay(to, -(SUIJINSAI_DAYS - 1)), to };
}

/** 決まり手の語。「恵まれ」は選手を下げる読みになりうるので出さない（言葉の審査、2026-12-22） */
const HIDDEN_TECHNIQUES = new Set(["恵まれ"]);

/** 結果の艇番（rank1）と出走表の艇番が合うときだけ、決まり手と進入コースを返す（食い違うときは別の選手の値を載せない） */
function winDetail(result, boat) {
  if (boat == null || result == null || result.rank1 !== boat) return { course: null, technique: null };
  const technique = result.winning_technique;
  return {
    course: result["actual_course_" + boat] ?? null,
    technique: technique && !HIDDEN_TECHNIQUES.has(technique) ? technique : null,
  };
}

/** 選手の表示（名前は出走表を先に、無ければ名簿。期・支部は名簿） */
function racerPart(entry, profile) {
  const period = String(profile?.registration_period ?? "").trim();
  return { name: entry?.player_name ?? profile?.name ?? null, period: period || null, branch: profile?.branch ?? null };
}

/**
 * 1人の初1着の1行にする。会場・レース・艇番・選手の欠けは行にしない理由にならず、取れた分だけ出す
 * @param {{racer_id:number, achieved_on:string, race_id:string}} milestone
 * @param {{races: Map<string, {venue_code:string, race_number:number}>, entries: Map<string, {boat_number:number, racer_id:number, player_name:string}[]>, results: Map<string, object>, profiles: Map<number, {name?:string, branch?:string, registration_period?:string}>}} src
 */
export function suijinsaiRow(milestone, { races, entries, results, profiles }) {
  const { racer_id, achieved_on, race_id } = milestone;
  const race = races.get(race_id);
  const entry = (entries.get(race_id) ?? []).find((e) => e.racer_id === racer_id);
  const boat = entry?.boat_number ?? null;
  return {
    racerId: racer_id,
    ...racerPart(entry, profiles.get(racer_id)),
    date: achieved_on,
    raceId: race_id,
    venueCode: race?.venue_code ?? null,
    raceNumber: race?.race_number ?? null,
    boat,
    ...winDetail(results.get(race_id), boat),
  };
}

/** 新しい日から並べる。同じ日は race_id の順 */
export function buildSuijinsaiRows(milestones, src) {
  return milestones
    .map((m) => suijinsaiRow(m, src))
    .sort((a, b) => (a.date === b.date ? (a.raceId < b.raceId ? -1 : 1) : a.date < b.date ? 1 : -1));
}
