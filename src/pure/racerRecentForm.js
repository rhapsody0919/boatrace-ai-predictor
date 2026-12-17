/**
 * 「直近30走の2連対率」の順位表の計算（純関数）。元の行は表 racer_recent_form（1選手1行、件数だけ。docs/design/racer-recent-form/db-draft.md）。
 * 「調子」とは呼ばない（30走の2連対率の揺れの約85%は偶然、data-scientist 2026-12-16）。差の列と棒は出さず、直近30走と前の1年の率を並べるだけ。
 * 載せる線はすべて目安（根拠なし、REPORT-2026-12-16 §1）。線を変えるときは job の p_since（今日−(RECENT_MAX_DAYS+PREV_DAYS+15)日）も同じ定数から出す。
 */
export const RECENT_WINDOW = 30;
export const PREV_DAYS = 365;
export const RECENT_MAX_DAYS = 180;
export const PREV_MIN_RUNS = 90;
export const FIRST_RUN_MIN_DAYS = 730;
// 表の rule_version（数え方を変えたら書き手と一緒に上げる。古い版の行は載せない）
export const RECENT_RULE_VERSION = 1;
/** 率を同じ順位にする桁（画面に出す 0.1pt の桁で比べる） */
const DIGITS = 3;

const num = (v) => (v === null || v === undefined ? NaN : Number(v));
const day = (v) => (typeof v === "string" ? v.slice(0, 10) : null);
const daysBetween = (fromIso, toIso) => Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000);

/**
 * 表に載せる行か。窓の大きさ・版・30走がそろう・窓の始まりが180日以内・前の1年が90走以上・初走から730日以上
 * @param {object} row racer_recent_form の行
 * @param {string} today YYYY-MM-DD（JST の今日）
 */
export function isListedRecentRow(row, today) {
  if (num(row.window_size) !== RECENT_WINDOW || num(row.prev_days) !== PREV_DAYS || num(row.rule_version) !== RECENT_RULE_VERSION) return false;
  if (num(row.recent_runs) !== RECENT_WINDOW || !(num(row.prev_runs) >= PREV_MIN_RUNS)) return false;
  const start = day(row.recent_start);
  const first = day(row.first_run_date);
  if (!start || !first) return false;
  return daysBetween(start, today) <= RECENT_MAX_DAYS && daysBetween(first, today) >= FIRST_RUN_MIN_DAYS;
}

/**
 * 載せる行を直近30走の2連対率で並べ、順位を付ける。同じ率（出す桁で丸めた値）は同じ順位（1, 2, 2, 4 …）、同じ順位の中は登録番号の順。
 * @param {object[]} rows racer_recent_form の行
 * @param {{today: string, racerClass?: string|null}} options racerClass で級を絞る（順位は絞った中で付け直す）
 */
export function buildRecentFormRanking(rows, { today, racerClass = null }) {
  const items = (rows ?? [])
    .filter((r) => isListedRecentRow(r, today))
    .filter((r) => racerClass === null || (r.racer_class ?? null) === racerClass)
    .map((r) => {
      const runs = num(r.recent_runs);
      const top2 = num(r.recent_top2);
      const prevRuns = num(r.prev_runs);
      const prevTop2 = num(r.prev_top2);
      return {
        racerId: num(r.racer_id), racerClass: r.racer_class ?? null,
        runs, top2, rate: top2 / runs, course1Runs: num(r.recent_course1),
        prevRuns, prevTop2, prevRate: prevTop2 / prevRuns,
        recentStart: day(r.recent_start), recentEnd: day(r.recent_end),
      };
    })
    .map((m) => ({ m, k: Number(m.rate.toFixed(DIGITS)) }));
  items.sort((a, b) => b.k - a.k || a.m.racerId - b.m.racerId);
  let rank = 0;
  return items.map(({ m, k }, i) => {
    if (i === 0 || k !== items[i - 1].k) rank = i + 1;
    return { ...m, rank };
  });
}
