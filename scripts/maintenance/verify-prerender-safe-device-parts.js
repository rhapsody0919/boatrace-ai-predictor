#!/usr/bin/env node
/**
 * ヘッダ・Cookie の帯・広告の枠・マイボードの入口が、端末の保存と日付を HTML に焼き込まず、hydrate で食い違わないことを守る
 *
 * 記事を build の時に HTML にする下準備。window の無い Node で描いた HTML を、保存の違う端末（jsdom）で hydrate する。
 * my_arm の on/off は、出し分けの窓の中の日に時計を固定して確かめる。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-prerender-safe-device-parts.js
 */
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

// 出し分けの窓（MY_ARM_UNTIL）と更新の印は今日の日付で変わるので、時計を窓の中の日に固定する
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
  // 訳の初期化は入れない（文言でなくクラスで確かめるので、訳はキーのままでよい）
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = async (path) => (await vite.ssrLoadModule(`/${path}`)).default;
  const Header = await load("src/components/Header.jsx");
  const CookieConsent = await load("src/components/CookieConsent.jsx");
  const AdSlot = await load("src/components/AdSlot.jsx");
  const app = h(MemoryRouter, null, h(Header), h(AdSlot, { placement: "articleEnd" }), h(CookieConsent));
  // ここまで window・document・localStorage を置かない（サーバーと同じ）
  const html = renderToString(app);
  check("ヘッダ・広告の枠・Cookie の帯を Node で描ける", html.includes("menu-btn"));
  for (const [label, mark] of [["マイボードの入口", "nav-btn-my"], ["更新の点", "site-updates-menu-dot"], ["広告の枠", "ad-slot"], ["Cookie の帯", "cookie-consent"]])
    check(`HTML に${label}を焼き込まない`, !html.includes(mark));

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/" });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot } = await import("react-dom/client");

  const hydrate = async (saved) => {
    window.localStorage.clear();
    for (const [key, value] of Object.entries(saved)) window.localStorage.setItem(key, value);
    window.document.body.innerHTML = `<div id="root">${html}</div>`;
    const errors = [];
    let root;
    await React.act(async () => {
      root = hydrateRoot(window.document.getElementById("root"), app, { onRecoverableError: (e) => errors.push(e.message) });
    });
    const count = (selector) => window.document.querySelectorAll(selector).length;
    const seen = { errors, my: count("a.nav-btn-my"), ad: count(".ad-slot"), consent: count(".cookie-consent") };
    await React.act(async () => root.unmount());
    return seen;
  };
  const arm = (value) => JSON.stringify({ v: 1, arm: value });

  const on = await hydrate({ "boatai-user:my-arm": arm("on"), "boatai:cookie-consent": "accepted" });
  check("my_arm=on・同意済みの端末で食い違わない", on.errors.length === 0, on.errors.join(" / "));
  check("hydrate の後、my_arm=on はマイボードと広告の枠が出て帯は出ない", on.my === 1 && on.ad === 1 && on.consent === 0, JSON.stringify(on));
  const off = await hydrate({ "boatai-user:my-arm": arm("off") });
  check("my_arm=off・同意の前の端末で食い違わない", off.errors.length === 0, off.errors.join(" / "));
  check("hydrate の後、my_arm=off は帯だけが出る", off.my === 0 && off.ad === 0 && off.consent === 1, JSON.stringify(off));
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
