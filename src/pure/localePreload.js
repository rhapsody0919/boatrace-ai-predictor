/**
 * /en/ 等を直に開いた時、訳の塊を本体の JS と同時に取り始める（index.html の head に入れる script）。
 * 訳が揃うまで描かない（src/main.jsx）ので、本体が動いてから取りに行くと、その分ヘッダも出ない時間が延びる。
 * link の rel="modulepreload" を script で足すのは、言語が URL で決まり、塊の名が build まで決まらないため。
 */
const LOCALE_MODULE = /\/locales\/([A-Za-z-]+)\/common\.json$/;

/** build の束（rollup の bundle）から { 言語: 塊の URL }。入口の束の ja は塊が無いので入らない */
export const localeChunks = (bundle) =>
  Object.fromEntries(
    Object.values(bundle ?? {}).flatMap((o) => {
      const lng = o.type === "chunk" && !o.isEntry ? o.facadeModuleId?.match(LOCALE_MODULE)?.[1] : null;
      return lng ? [[lng, `/${o.fileName}`]] : [];
    }),
  );

export const localePreloadTags = (chunks) => {
  if (Object.keys(chunks).length === 0) return [];
  const script = `(function(){var p=${JSON.stringify(chunks)}[location.pathname.split("/")[1]];if(!p)return;var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=p;document.head.appendChild(l)})()`;
  return [{ tag: "script", children: script, injectTo: "head" }];
};
