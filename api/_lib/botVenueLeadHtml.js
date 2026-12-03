// ボット向けの会場ページの最下部の「ボートレース{会場}の出走表・結果・データ」の節の HTML（2026-12-02）。副作用なし。
// 人の VenueLead と同じ並び（見出し → 本文1段落）。エスケープの関数は呼び手（botPageRender.js）から受ける。lead が無い（ja 以外）なら空
export function venueLeadHtml(lead, esc) {
  if (!lead) return "";
  return `<section>\n<h2>${esc(lead.title)}</h2>\n<p>${esc(lead.text)}</p>\n</section>`;
}
