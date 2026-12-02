// ボット向けのトップの「ボートレースのデータ分析で見られること」の節の HTML（2026-12-02）。副作用なし。
// 人の HomeDataGuide と同じ並び（題 → 導入 → リンクと説明の行）。題は h3 にせず段落に置く
// （トップの見出しの並びは verify-bot-page-function が固定している。文字は人の画面の部分集合のまま）。
// エスケープの関数は呼び手（botPageHtml.js）から受ける（botPageHtml.js との循環を作らない）。g が無い（ja 以外）なら空
export function dataGuideHtml(g, esc) {
  if (!g) return [];
  const row = (i) =>
    `<li><a href="${esc(i.href)}">${esc(i.label)}</a><span>${esc(i.text)}</span></li>`;
  return [
    "<div>",
    `<p>${esc(g.title)}</p>`,
    `<p>${esc(g.lead)}</p>`,
    `<ul>\n${g.items.map(row).join("\n")}\n</ul>`,
    "</div>",
  ];
}
