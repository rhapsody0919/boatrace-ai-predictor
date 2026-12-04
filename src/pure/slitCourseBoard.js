/**
 * 全国・全場の表の「スリット隊形×コース」（候補④ 段3）の表の形。RPC get_slit_course_board（マイグレーション 226）の jsonb を、
 * 行＝形を問わない＋7形、列＝1〜6コースの率にする。案: docs/design/wt-all-venues-board/db-draft.md §2
 * - 率は件数から出す（表は率を持たない）。分母は行のレース数（コースごとに同じ）
 * - 色の判定は「その形」対「その形でないレース」（all − 形）。|z|>3.24（7形×6コースの42セルの Bonferroni、data-scientist 2026-12-04）。
 *   見せる差は「形を問わない」との差（その形でない側より高ければ形を問わないより高い。向きは同じ）
 * - 30R 未満は灰の字で色なし。0R は「—」
 * - 書きかけの日・版の混在は「更新中」（キャッシュしない）。数えた日が窓より少ない（取り逃し）は欠けの日数を出す
 */
import { SLIT_FORMS } from "./slitForms.js";
import { judgeRateVsBaseline } from "./compareBaseline.js";

export const SLIT_BOARD_CLASSES = ["all", "A1", "A2", "B"];
/** 期間（日）。null は全期間。既定は直近90日（オーナー 2026-12-04） */
export const SLIT_BOARD_DAYS = [90, 365, null];
export const SLIT_BOARD_METRICS = ["first", "top2", "top3"];
export const SLIT_BOARD_ROWS = ["all", ...SLIT_FORMS];
export const Z_LINE_SLIT = 3.24;
export const SLIT_MIN_N = 30;
/** 窓の終わりがこの日数より前なら「止まっている」（目安、根拠なし。db-draft §2） */
export const SLIT_STALE_DAYS = 3;

const DAY_MS = 86400000;
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** RPC の forms を形ごとの { races, first[6], top2[6], top3[6] } にする。知らない形は throw（RPC と画面の食い違いを黙って捨てない） */
function formsByName(forms) {
  const map = new Map();
  for (const f of forms ?? []) {
    if (!SLIT_BOARD_ROWS.includes(f.form)) throw new Error(`get_slit_course_board が知らない形を返した: ${f.form}`);
    map.set(f.form, {
      races: Number(f.races),
      first: (f.first ?? []).map(Number),
      top2: (f.top2 ?? []).map(Number),
      top3: (f.top3 ?? []).map(Number),
    });
  }
  return map;
}

/** 1セル。形の行は、その形でないレース（all − 形）と比べて偶然の幅を超えた所だけ印を付ける */
function cellOf(form, f, all, allRate, metric, i) {
  if (f.races === 0) return { rate: null, few: true, mark: null };
  const rate = (f[metric][i] / f.races) * 100;
  const few = f.races < SLIT_MIN_N;
  if (form === "all" || few) return { rate, few, mark: null };
  const restN = all.races - f.races;
  const restRate = restN > 0 ? ((all[metric][i] - f[metric][i]) / restN) * 100 : null;
  const dir = judgeRateVsBaseline({ rate, baseline: restRate, n: f.races, minN: SLIT_MIN_N, zLine: Z_LINE_SLIT })?.dir;
  return { rate, few, mark: dir === "high" || dir === "low" ? { dir, diff: rate - allRate[i] } : null };
}

/** 事実の一言: 色の付いたセルのうち、形を問わないとの差が最も大きい所 */
function headlineOf(rows, allRate) {
  let best = null;
  for (const row of rows)
    row.cells.forEach((c, i) => {
      if (c.mark && (!best || Math.abs(c.mark.diff) > Math.abs(best.diff)))
        best = { form: row.form, course: i + 1, rate: c.rate, base: allRate[i], diff: c.mark.diff };
    });
  return best;
}

/** 窓の状態（書きかけの日・版の混在は更新中、数えた日が窓より少ない分は欠けの日数） */
const windowOf = (raw) => ({
  windowFrom: raw?.window_from ?? null,
  windowTo: raw?.window_to ?? null,
  updating: Number(raw?.days_inconsistent ?? 0) > 0 || (raw?.rule_versions ?? []).length > 1,
  missingDays: Math.max(0, Number(raw?.days_expected ?? 0) - Number(raw?.days_counted ?? 0)),
});

const EMPTY_FORM = { races: 0, first: [], top2: [], top3: [] };

/**
 * @param {object} raw RPC の戻り（window_from・window_to・days_expected・days_counted・days_inconsistent・rule_versions・forms）
 * @param {{metric: "first"|"top2"|"top3", today: string}} opts today は JST の今日（YYYY-MM-DD）
 */
export function buildSlitCourseBoard(raw, { metric, today }) {
  if (!SLIT_BOARD_METRICS.includes(metric)) throw new Error(`知らない率: ${metric}`);
  const forms = formsByName(raw?.forms);
  const all = forms.get("all");
  const base = windowOf(raw);
  // まだ数えていない（失敗ではない。画面は書き分ける）
  if (!all || all.races === 0) return { ...base, empty: true, stale: false, rows: [], headline: null };
  const allRate = all[metric].map((x) => (x / all.races) * 100);
  const rows = SLIT_BOARD_ROWS.map((form) => {
    const f = forms.get(form) ?? EMPTY_FORM;
    return { form, races: f.races, cells: [0, 1, 2, 3, 4, 5].map((i) => cellOf(form, f, all, allRate, metric, i)) };
  });
  const stale = daysBetween(base.windowTo, today) > SLIT_STALE_DAYS;
  return { ...base, empty: false, stale, rows, headline: headlineOf(rows, allRate) };
}
