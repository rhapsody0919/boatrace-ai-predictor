/**
 * 思考アシストの用語のシートの「期間: …」の1行（意味の次。plan.md §14、R-206 と同じ形、取りまとめ 12/10）。
 * 値の期間が決まっている用語だけ。用語の定義だけのもの（級・枠なり・合成オッズ など）と、
 * 今日の値（展示・展示ST など）には付けない。thinkingAssistCopy.js が大きさの上限にあるので分けた。
 * 「2019/4/1〜レースの前日」は龍神ソナーの過去レース（scripts/ml/analogy/v16_morning.py の POOL_FROM と cutoff）と、
 * イン崩れ注意度の帯（scripts/lib/inCaution.js）の期間
 */
// 堅い？荒れる？のシート・セオリーカードの件数の札の下の1行も同じ（M2、取りまとめ 12/12）
export const POOL = "期間: 2019/4/1〜レースの前日";

const PERIODS = Object.freeze({
  勝率差: POOL,
  類似レース: POOL,
  "全国・級の並びが同じ": POOL,
  全国の全レース: POOL,
  過去の1着: POOL,
  差がつく材料: POOL,
  展示タイムの順位ごとの割合: POOL,
  直近30走の1着率: "期間: 前日までの直近30走",
  平均ST: "期間: 前日までの直近30走",
  今節の平均着順点: "期間: この節の前日まで",
  // 公式の出走表の値。窓は節の初日で決まる（racecardRateWindow.js、official-data-spec 2026-12-12）
  全国勝率: "期間: 節の初日の月を含む6か月（その月の5か月前の1日から今節の前まで）",
  当地勝率: "期間: 節の初日の年の前々年の1月1日から今節の前まで",
  モーター2連率: "期間: そのモーターを使い始めてから",
  // 万舟の割合の箱は、全国・級の並びが同じ過去レースと類似レースの2本（どちらも POOL）
  万舟: POOL,
});

// 会場に絞った「{会場}・級の並びが同じ」は全国と同じ期間（glossaryForTerm と同じ組み立て）
const VENUE_CLASS_LINEUP_SUFFIX = "・級の並びが同じ";

/** @param {string} term @returns {string|undefined} */
export function glossaryPeriod(term) {
  if (PERIODS[term]) return PERIODS[term];
  if (term.endsWith(VENUE_CLASS_LINEUP_SUFFIX)) return POOL;
  return undefined;
}
