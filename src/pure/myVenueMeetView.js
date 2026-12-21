/**
 * /my の会場の部品「今節の得点率と勝負駆け」（B5）の見せ方を決める。会場→今日の節は getSeriesOfDate（start_date が今日を含む節だけ返す）、
 * 節の中身は getMeetPage（節ページと同じ）。ここは2つの取得の結果から、何を出すかだけを決める純関数
 *
 * - "loading": 節（meet が undefined）か、節の中身（page が null）がまだ
 * - "noMeet": 今日その会場に節が無い（meet が null）→ 「今日は節の開催がない」の1行
 * - "outOfScope": 節はあるが SG・G1・G2 以外（一般戦・G3）で節ページの対象外 → 「対象外」と言う1行（開幕前と言わない。ファン評価 12/21 P1）
 * - "notOpen": 節はあるが中身を出せない（開幕前・見つからない）→ 1行
 * - "body": 順位表・準優ボーダー・勝負駆け・勝ち上がり（節ページと同じ MeetBody）
 *
 * @param {object|null|undefined} meet getSeriesOfDate の値（無ければ null、取得前は undefined）
 * @param {{state: string}|null|undefined} page getMeetPage の値（取得前は null か undefined）
 * @returns {"loading"|"noMeet"|"outOfScope"|"notOpen"|"body"}
 */
export const NOT_OPEN_STATES = Object.freeze(["preOpen", "notFound"]);

/** 予選が終わった後の段階。勝ち上がり（準優・優勝戦）を順位表より先に出す（ファン評価 12/21 P1） */
export const AFTER_PRELIM_STATES = Object.freeze(["prelimDone", "semifinalDay", "finalDay", "finished"]);

export function venueMeetView(meet, page) {
  if (meet === undefined) return "loading";
  if (meet === null) return "noMeet";
  if (!page) return "loading";
  if (page.state === "outOfScope") return "outOfScope";
  return NOT_OPEN_STATES.includes(page.state) ? "notOpen" : "body";
}
