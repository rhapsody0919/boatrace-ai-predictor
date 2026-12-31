/**
 * 記事を直に開いた時、markdown の描画の塊を本体の JS と同時に取り始める（index.html の head に入れる script）。
 * 塊は BlogPost が動いてから頼むので、先読みが無いと本体の後の1段になる（ADR-0123 の追記）。
 */
const BODY_MODULE = /\/components\/blog\/ArticleBody\.jsx$/;

/** build の束（rollup の bundle）から、描画の塊とその静的な依存の URL（入口の塊は除く）。塊が無い build では空 */
export const articleChunks = (bundle) => {
  const chunks = Object.values(bundle ?? {}).filter((o) => o.type === "chunk");
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const found = new Set();
  const visit = (chunk) => {
    if (!chunk || chunk.isEntry || found.has(chunk.fileName)) return;
    found.add(chunk.fileName);
    (chunk.imports ?? []).forEach((name) => visit(byName.get(name)));
  };
  visit(chunks.find((c) => BODY_MODULE.test(c.facadeModuleId ?? "")));
  return [...found].map((name) => `/${name}`);
};

/** 記事の URL（言語版も）なら先に取る URL の列、ほかは空。head の script にこの関数の文のまま入れるので、外の物を読まない */
export function articleHrefs(hrefs, pathname) {
  return /^(\/(en|zh-TW|ko))?\/blog\/[^/]+\/?$/.test(pathname) ? hrefs : [];
}

export const articlePreloadTags = (hrefs) => {
  if (hrefs.length === 0) return [];
  const script = `(${articleHrefs})(${JSON.stringify(hrefs)},location.pathname).forEach(function(h){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=h;document.head.appendChild(l)})`;
  // head の頭に置く。CSS の link の後だと script が CSS を待つ（src/pure/localePreload.js と同じ）
  return [{ tag: "script", children: script, injectTo: "head-prepend" }];
};
