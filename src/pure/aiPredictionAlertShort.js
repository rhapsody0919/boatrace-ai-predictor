/**
 * /ai-prediction「今日のアラート」の短い一覧（モックの「3件＋一覧へのリンク」、窓口 2026-12-21）。
 * これから走る（締切前の）行を締切の近い順に n 件。締切前が無い日は、直近に終わった行を n 件（結果を見せる）。
 * @param {{ items: object[], open: object[], closed: object[] }} a items は締切の近い順の全件、open/closed は splitByDeadline の結果
 * @returns {object[]}
 */
export function shortAlerts({ open, closed }, n = 3) {
  return open.length > 0 ? open.slice(0, n) : closed.slice(-n);
}
