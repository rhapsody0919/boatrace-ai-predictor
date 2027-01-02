/**
 * 直に開いた画面の塊を先読みする。記事を直に開いた時、markdown の描画の塊を本体の JS と同時に取り始める（index.html の head に入れる script）。
 * 塊は BlogPost が動いてから頼むので、先読みが無いと本体の後の1段になる（ADR-0123 の追記）。
 */
import { TODAY_CACHE_TTL } from "./cacheTtl.js";

const BODY_MODULE = /\/components\/blog\/ArticleBody\.jsx$/;

/** build の束（rollup の bundle）から、モジュールの塊とその静的な依存の URL（入口の塊は除く）。塊が無い build では空 */
const chunksOf = (bundle, module) => {
  const chunks = Object.values(bundle ?? {}).filter((o) => o.type === "chunk");
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const found = new Set();
  const visit = (chunk) => {
    if (!chunk || chunk.isEntry || found.has(chunk.fileName)) return;
    found.add(chunk.fileName);
    (chunk.imports ?? []).forEach((name) => visit(byName.get(name)));
  };
  visit(chunks.find((c) => module.test(c.facadeModuleId ?? "")));
  return [...found].map((name) => `/${name}`);
};

export const articleChunks = (bundle) => chunksOf(bundle, BODY_MODULE);

/** 記事の URL（言語版も）なら先に取る URL の列、ほかは空。head の script にこの関数の文のまま入れるので、外の物を読まない */
export function articleHrefs(hrefs, pathname) {
  return /^(\/(en|zh-TW|ko))?\/blog\/[^/]+\/?$/.test(pathname) ? hrefs : [];
}

// head の頭に置く。CSS の link の後だと script が CSS を待つ（src/pure/localePreload.js と同じ）
const preloadTags = (select, data) => [
  {
    tag: "script",
    children: `(${select})(${JSON.stringify(data)},location.pathname).forEach(function(h){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=h;document.head.appendChild(l)})`,
    injectTo: "head-prepend",
  },
];

export const articlePreloadTags = (hrefs) => (hrefs.length === 0 ? [] : preloadTags(articleHrefs, hrefs));

const ANY_LANG = "(/(en|zh-TW|ko))?";
/** [URL の型, src/pages の塊にした画面]。画面の割り当ては src/AppRouter.jsx と同じにする */
export const PAGE_TARGETS = [
  [`${ANY_LANG}/faq`, "FAQ"],
  [`${ANY_LANG}/how-to-use`, "HowToUse"],
  [`${ANY_LANG}/about`, "About"],
  [`${ANY_LANG}/updates`, "SiteUpdates"],
  [`${ANY_LANG}/responsible-gambling`, "ResponsibleGambling"],
  [`${ANY_LANG}/grandprix`, "GrandPrixPage"],
  [`${ANY_LANG}/profile`, "Profile"],
  [`${ANY_LANG}/blog`, "Blog"],
  [`${ANY_LANG}/racers`, "RacersPage"],
  [`${ANY_LANG}/racers/st-ranking`, "StRankingPage"],
  [`${ANY_LANG}/racers/form-ranking`, "FormRankingPage"],
  [`${ANY_LANG}/racers/technique-ranking`, "TechniqueRankingPage"],
  [`${ANY_LANG}/races`, "RaceHistory"],
  [`${ANY_LANG}/accuracy/history`, "AccuracyHistory"],
  [`${ANY_LANG}/ai-prediction`, "AiPrediction"],
  [`${ANY_LANG}/share/today-sheet`, "TodaySheet"],
  ["/guide", "ContentHub"],
  ["/en/guide", "EnglishGuide"],
  ["/zh-TW/guide", "ZhTwGuide"],
  ["/ko/guide", "KoGuide"],
];

/** 画面ごとの [URL の型, 先に取る URL の列]。塊が無い画面は入れない */
export const pageTable = (bundle) =>
  PAGE_TARGETS.map(([path, name]) => [path, chunksOf(bundle, new RegExp(`/pages/${name}\\.jsx$`))]).filter(
    ([, hrefs]) => hrefs.length > 0,
  );

/** URL に当たる画面の先に取る列。head の script にこの関数の文のまま入れるので、外の物を読まない */
export function pageHrefs(table, pathname) {
  const hit = table.find(([path]) => new RegExp(`^${path}/?$`).test(pathname));
  return hit ? hit[1] : [];
}

export const pagePreloadTags = (table) => (table.length === 0 ? [] : preloadTags(pageHrefs, table));

/**
 * レースの画面を直に開いた時は、見出しを描くのに要る軽い版の全レースを本体の JS と同時に取り始め、画面の取得へ手渡す。
 * <link rel="preload"> は使わない（WebKit は fetch() で使い回さず、同じ取得が2回飛ぶ）。
 * URL は src/services/predictionQueries2.js の getPredictions({ light: true }) と同じ字にする
 */
export function racePredictionsHref(pathname) {
  const hit = /^(?:\/(?:en|zh-TW|ko))?\/race\/(\d{4}-\d{2}-\d{2})-\d{2}-\d{2}\/?$/.exec(pathname);
  return hit ? `/api/predictions/${hit[1]}?light=true` : null;
}

// head の script にこの2つの関数の文のまま入れるので、外の物を読まない
export function startEarlyFetch(href, win) {
  if (!href) return;
  // 端末の保存が有効なら、画面は取りに行かないので始めない。時間は src/pure/cacheTtl.js の cacheTtlMs と同じ（検査が照らす）
  try {
    var date = href.slice(17, 27);
    var saved = String(win.localStorage.getItem("boatai:predictions-light-" + date));
    var at = Number((/"timestamp":(\d+)\}$/.exec(saved.slice(-40)) || [])[1]);
    var jst = function (ms) { return new Date(ms + 32400000).toISOString().slice(0, 10); };
    if (at && Date.now() - at < (date >= jst(at) && date <= jst(Date.now()) ? 60000 : 1800000)) return;
  } catch (e) {
    // 保存を読めない端末では始める
  }
  var res = win.fetch(href);
  // 引き取る前に失敗しても unhandledrejection にしない（失敗は引き取る側が res から受け取る）
  res.catch(function () {});
  win.__boataiEarlyFetch = { href: href, res: res, at: Date.now() };
}

/** 先に始めた同じ URL の取得を1度だけ引き取る。無ければ null。先の取得が失敗していれば retry で取り直す */
export function takeEarlyFetch(href, retry, win, now = Date.now()) {
  const early = win.__boataiEarlyFetch;
  if (early?.href !== href) return null;
  delete win.__boataiEarlyFetch;
  // 当日の値を保存から使い回す時間より古い返事は捨てる。短くすると遅い回線（本体の受け取りが長い）で2回取る
  if (now - early.at > TODAY_CACHE_TTL) return null;
  return early.res.catch(() => retry(href));
}

export const racePredictionsPreloadTag = () => ({
  tag: "script",
  children: `(${startEarlyFetch})((${racePredictionsHref})(location.pathname),window)`,
  injectTo: "head-prepend",
});
