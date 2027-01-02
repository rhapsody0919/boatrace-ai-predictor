#!/usr/bin/env node
/**
 * 会場の各レースの AI の見込みの仮の数字と「読み込み中」を HTML に焼き込まないことと、HTML を読み進めた人を着地で動かさないことを守る
 *
 * 会場ページを要求ごとに HTML にする下準備。window の無い Node（TZ=UTC）で描いた HTML を、端末（jsdom）で hydrate する。
 * DB・.env は要らない。使い方: node scripts/maintenance/verify-ssr-safe-venue-picks.js
 */
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
process.env.VITE_SUPABASE_ANON_KEY = "dummy";

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const React = await import("react");
  const h = React.createElement;
  const { renderToString } = await import("react-dom/server");
  const { MemoryRouter } = await import("react-router-dom");
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  await load("src/i18n.js");
  const VenueRacePicks = (await load("src/components/venue/VenueRacePicks.jsx")).default;
  const { useLandingScroll } = await load("src/pages/VenueRaceListPageScroll.js");

  const picks = h(MemoryRouter, null, h(VenueRacePicks, { raceId: "2027-01-02-12-01", raceHref: "/race/x", finished: false }));
  // 次のレースの着地の代わりに、URL の #id への着地で見る（同じ effect の中）
  const Landing = () => {
    const grid = React.useRef(null);
    const marker = React.useRef(null);
    useLandingScroll(null, grid, marker);
    return h("div", { id: "target" }, "t");
  };
  const landing = h(Landing);

  // ここまで window・document・localStorage を置かない（サーバーと同じ）
  const picksHtml = renderToString(picks);
  const landingHtml = renderToString(landing);
  check("HTML に「読み込み中」を焼き込まない", picksHtml.includes("venue-picks") && !picksHtml.includes("読み込み中"), picksHtml.slice(0, 200));
  check("HTML に仮の見込みの数字を焼き込まない", !/<b>\d|見込み \d/.test(picksHtml), picksHtml.match(/<b>\d[^/]*|見込み \d+%/)?.[0]);

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/venue/12#target" });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  let moves = 0;
  window.scrollTo = () => {
    moves += 1;
  };
  window.Element.prototype.scrollIntoView = window.scrollTo;
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot, createRoot } = await import("react-dom/client");
  // 取得は試さない（失敗の console.error は出る）
  console.error = () => {};

  const mount = async (html, app, scrollY) => {
    moves = 0;
    Object.defineProperty(window, "scrollY", { value: scrollY, configurable: true });
    window.document.body.innerHTML = `<div id="root">${html ?? ""}</div>`;
    const container = window.document.getElementById("root");
    const errors = [];
    let root;
    await React.act(async () => {
      if (html === null) {
        root = createRoot(container);
        root.render(app);
      } else root = hydrateRoot(container, app, { onRecoverableError: (e) => errors.push(e.message) });
    });
    const seen = { errors, moves, text: container.textContent };
    await React.act(async () => root.unmount());
    return seen;
  };

  const hydrated = await mount(picksHtml, picks, 0);
  check("見込みの欄は食い違わない", hydrated.errors.length === 0, hydrated.errors.join(" / ").slice(0, 200));
  check("hydrate の後は今までどおり欄を描く", /AI の1着の見込み/.test(hydrated.text) && /17%|読み込み|出ていません|読み込めません/.test(hydrated.text), hydrated.text.slice(0, 200));

  const top = await mount(landingHtml, landing, 0);
  check("HTML を開いて読み進めていなければ着地する", top.moves > 0 && top.errors.length === 0, JSON.stringify(top.moves));
  const read = await mount(landingHtml, landing, 600);
  check("hydrate の前に読み進めていれば着地しない", read.moves === 0, JSON.stringify(read.moves));
  const spa = await mount(null, landing, 600);
  check("画面の中で開いた時（createRoot）は今までどおり着地する", spa.moves > 0, JSON.stringify(spa.moves));
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
