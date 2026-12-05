/**
 * 節ページ（/venue/:venueCode/meet/:startDate、BOA-682）が対象にする節か。画面（src/utils/meetPageModel.js）・サイトマップ・
 * 生の HTML の head の材料の関数（api/_lib/pageHeadMeet.js）が同じ判定を使う（api は src/utils を読めないので src/pure に置く）。
 * 設計: docs/design/meet-page/plan.md §2
 */

/** 節ページの対象グレード */
export const MEET_PAGE_GRADES = ["SG", "G1", "G2"];

/**
 * 通常の得点率の節ではない開催（spec FR-1.8）。グランプリはトライアルとシリーズが
 * 同居して優勝戦が2本、クイーンズクライマックスは予選の種別に「予選」が付かない、
 * トーナメントは準優が無い。混ぜて順位・ボーダーを出すと誤った案内になる
 */
const OUT_OF_SCOPE_TITLE = /グランプリ|クイーンズクライマックス|トーナメント/;

export function isOutOfScopeMeetTitle(title) {
  if (!title) return false;
  return OUT_OF_SCOPE_TITLE.test(String(title).normalize("NFKC"));
}
