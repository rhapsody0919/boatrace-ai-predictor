#!/usr/bin/env node
/**
 * お気に入り・マイに足す・気になるのボタンと取り直しの印が、サーバーで描けて、その HTML を hydrate しても食い違わないことを守る
 *
 * ページを要求ごとに HTML にする下準備。window の無い Node で描いた HTML を、保存のある端末（jsdom）で hydrate する。
 * 知らせ（トースト）は body へ出すので、サーバーでは描かず、hydrate の後に出る。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-ssr-safe-buttons.js
 */
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

// 時計は固定する（レースの日付で出し分ける部品が、回す時刻で変わらないように）
const RealDate = Date;
const NOW = new RealDate("2027-01-02T12:00:00+09:00").getTime();
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [NOW]));
  }
  static now() {
    return NOW;
  }
};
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
  const FavoriteStarButton = (await load("src/components/common/FavoriteStarButton.jsx")).default;
  const MyAddPartButton = (await load("src/components/my/MyAddPartButton.jsx")).default;
  const RacePinButton = (await load("src/components/my/RacePinButton.jsx")).default;
  const { useResumeTick, useResumeWatcher } = await load("src/hooks/useResumeRefresh.js");
  const Tick = () => h("i", { className: "tick" }, useResumeTick());
  const Watcher = () => h("b", { className: "failed" }, String(useResumeWatcher().failed));

  const parts = [
    ["お気に入りのボタン", () => h(FavoriteStarButton, { type: "venue", id: 12, name: "住之江", entry: "venue_page", withLabel: true }), ".favorite-star-button"],
    ["マイに足すボタン", () => h(MyAddPartButton, { card: "venue.courseFirstRate", params: { venueCode: 12 }, entry: "venue_page" }), ".my-add-part-button"],
    ["気になるのボタン", () => h(RacePinButton, { raceId: "2027-01-02-12-01" }), ".race-pin-button"],
    ["取り直しの印", () => h(Tick), ".tick"],
    ["取り直しの失敗の印", () => h(Watcher), ".failed"],
  ];

  // ここまで window・document・localStorage を置かない（サーバーと同じ）
  const rendered = parts.map(([label, part, selector]) => {
    const app = h(MemoryRouter, { initialEntries: ["/venue/12"] }, part());
    try {
      return { label, selector, app, html: renderToString(app) };
    } catch (error) {
      check(`${label}を Node で描ける`, false, error.message);
      return null;
    }
  });

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/venue/12" });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot } = await import("react-dom/client");
  window.localStorage.setItem("boatai-user:favorites:v1", '{"racers":[],"venues":[12]}');
  window.localStorage.setItem("ryujin-radar-theme", "dark");

  for (const { label, selector, app, html } of rendered.filter(Boolean)) {
    check(`${label}を Node で描ける`, html.length > 0);
    window.document.body.innerHTML = `<div id="root">${html}</div>`;
    const errors = [];
    let root;
    await React.act(async () => {
      root = hydrateRoot(window.document.getElementById("root"), app, { onRecoverableError: (e) => errors.push(e.message) });
    });
    check(`${label}は保存のある端末で食い違わない`, errors.length === 0, errors.join(" / ").slice(0, 200));
    check(`${label}は hydrate の後も出ている`, Boolean(window.document.querySelector(`#root ${selector}`)), window.document.body.innerHTML.slice(0, 200));
    if (selector === ".favorite-star-button")
      check("hydrate の後は保存したお気に入りを読む", window.document.querySelector(selector).getAttribute("aria-pressed") === "true");
    // 押した知らせは body へ出る（sticky な親の外）
    if (selector.endsWith("-button")) {
      const button = window.document.querySelector(`#root ${selector}`);
      const before = button.getAttribute("aria-pressed");
      await React.act(async () => button.click());
      const outside = [...window.document.body.children].filter((el) => el.id !== "root");
      check(`${label}を押すと印が切り替わる`, button.getAttribute("aria-pressed") !== before, String(before));
      check(`${label}を押した知らせは body へ出る`, outside.some((el) => el.textContent.length > 0), window.document.body.innerHTML.slice(0, 300));
    }
    await React.act(async () => root.unmount());
  }
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
