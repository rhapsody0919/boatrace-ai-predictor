/**
 * 会場ページ（/venue/N）の見出しの直下に置く常設の要約2行（BOA-1189 GS02-b、2026-10-31 オーナー決定）。
 *
 * - 1行目: 直近1年の1コースの1着率と全国の値。全国と比べる文（高い・低い）は、その会場を除く全国との差が
 *   Bonferroni を通った会場だけ（vsNational.course1）。ほかの会場は「差ははっきりしない」
 * - 2行目: 逃げ以外の決まり手の上位3つ（「上位3つ」と書く。全部の列挙に読ませない）。どれにも全国の値を添え、
 *   「全国より多い／少ない」は全国との差が Bonferroni を通った決まり手（vsNational.makuri・makurizashi）だけに書く（全レースのうちの割合）。逃げは1コース1着の95.6%で、
 *   1行目と同じことを言い直すので文に入れない（docs/reference/venue-summary-stats.md「1コースの逃げと…」）
 *
 * 人の画面（VenueSummaryLines）とボット向け HTML（botPageModel.js の buildVenueModel）が同じ関数を使う。
 * Node からも import するため、ブラウザ専用の依存を持ち込まない。検証: scripts/maintenance/verify-venue-summary.js
 */
import { VENUE_SUMMARY_STATS } from "../data/venueSummaryStats.js";
import { formatSigned } from "../pure/dataFormat.js";

/** 2行目に出す決まり手（逃げは除く。恵まれは割合で会場を比べないので出さない） */
const SECOND_LINE_TECHNIQUES = ["sashi", "makuri", "makurizashi", "nuki"];
const SECOND_LINE_COUNT = 3;


/** 件数は全言語で3桁区切り（2,376） */
export const formatCount = (n) => n.toLocaleString("en-US");
/** 割合は小数1桁（53.0 も 53.0 と書く） */
export const formatRate = (r) => r.toFixed(1);
/** 会場と全国の差（pt）。表示の桁に丸めた値どうしの差で、文の数字と引き算が合う */
const diffOf = (rate, national) =>
  formatSigned(Number(formatRate(rate)) - Number(formatRate(national)), 1);

/**
 * @param {(key: string, params?: object) => string} t
 * @param {number} venueCode - 1〜24
 * @param {typeof VENUE_SUMMARY_STATS} [stats]
 * @returns {{course: string, techniques: string, notable: string|null} | null} 会場の値が無ければ null。notable は偶然の幅を超えた差の名前（無ければ null）
 */
export function venueSummaryLines(t, venueCode, stats = VENUE_SUMMARY_STATS) {
  const venue = stats.venues[venueCode];
  if (!venue) return null;
  const course1 = venue.courses.find((c) => c.course === 1);
  const national1 = stats.national.courses.find((c) => c.course === 1);
  // 全国との比べは「高い・低い・はっきりしない」の字でなく、全国の値と差の数字で出す（plan.md §14 V-22、
  // 2026-10-31 の BOA-1189 の決定を上書き）。差は表示の桁（1桁）に丸めた値どうしの差
  const course = t("venueSummary.course1Diff", {
    venue: t(`venues.${venueCode}`),
    // 窓の終わりの日。月1回の更新が遅れても「直近1年」がいつまでかが文で分かる（wording-editor、BOA-1189）
    to: venueSummaryPeriod(stats).to,
    races: formatCount(venue.races),
    rate: formatRate(course1.rate),
    nationalRaces: formatCount(stats.national.races),
    nationalRate: formatRate(national1.rate),
    diff: diffOf(course1.rate, national1.rate),
  });
  const topSlugs = [...SECOND_LINE_TECHNIQUES]
    .sort(
      (a, b) =>
        venue.techniques[b].count - venue.techniques[a].count ||
        SECOND_LINE_TECHNIQUES.indexOf(a) - SECOND_LINE_TECHNIQUES.indexOf(b),
    )
    .slice(0, SECOND_LINE_COUNT);
  // どの決まり手にも全国の値を添える（会場の上位は全国の順とほぼ同じなので、値だけだと「全国より多い」と
  // 読まれる。BOA-1189 ファン評価2周目、2026-11-01 オーナー決定）
  const items = topSlugs.map((slug) =>
    t("venueSummary.techniqueItemDiff", {
      // 用語集どおり「ローマ字＋英語」（Nige (Escape)）。カードの表・もっと詳しくと同じ表記にする
      name: t(`techniques.${slug}`),
      rate: formatRate(venue.techniques[slug].rate),
      nationalRate: formatRate(stats.national.techniques[slug].rate),
      diff: diffOf(venue.techniques[slug].rate, stats.national.techniques[slug].rate),
    }),
  );
  // 「全国より多い／少ない」の字は外し、項目ごとの差の数字に任せる（plan.md §14 V-22）
  const techniques = t("venueSummary.techniques", {
    list: items.join(t("listSeparator")),
  });
  // 偶然の幅を超えた差（Bonferroni を通った物、vsNational）の名前。字の判定の代わりに「?」で示す（plan.md §14 V-22）
  const notable = [
    venue.vsNational.course1 ? t("venueSummary.course1Name") : null,
    ...topSlugs.filter((slug) => venue.vsNational[slug]).map((slug) => t(`techniques.${slug}`)),
  ].filter(Boolean);
  return {
    course,
    techniques,
    notable: notable.length > 0 ? notable.join(t("venueSummary.namesSeparator")) : null,
  };
}

/** 要約の期間（2025/10/31〜2026/10/30 の形。カードの脚注と同じ） */
export function venueSummaryPeriod(stats = VENUE_SUMMARY_STATS) {
  const fmt = (d) => d.replaceAll("-", "/");
  return { from: fmt(stats.from), to: fmt(stats.to) };
}
