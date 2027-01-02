#!/usr/bin/env node
/**
 * 今の時刻・画面の幅・公式の札が付く時刻の文が、端末の値を HTML に焼き込まず、hydrate で食い違わないことを守る
 *
 * ページを要求ごとに HTML にする下準備。サーバー（TZ=UTC）で描いた HTML を、時計・TZ・幅の違う端末（jsdom）で hydrate する。
 * DB・.env は要らない。使い方: node scripts/maintenance/verify-ssr-safe-clock-width.js
 */
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

const RealDate = Date;
let now = 0;
const at = (jst) => {
  now = new RealDate(`2027-01-02T${jst}:00+09:00`).getTime();
};
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [now]));
  }
  static now() {
    return now;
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
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  const { useNowHHMM } = await load("src/hooks/useNowHHMM.js");
  const { useMinWidth } = await load("src/hooks/useMinWidth.js");
  const { OfficialLabelsTiming } = await load("src/pages/VenueRaceListPageParts.jsx");

  const venueRaces = [{ id: "2027-01-02-12-12", startTime: "20:36", rawData: {} }];
  const Clock = () => h("i", null, useNowHHMM(true) ?? "-");
  const Width = () => h("b", null, useMinWidth(1440) ? "wide" : "narrow");
  const app = h(React.Fragment, null, h(Clock), h(Width), h(OfficialLabelsTiming, { venueRaces }));

  // サーバーと同じ: window・document・localStorage を置かない。関数は UTC で動く
  process.env.TZ = "UTC";
  at("18:15");
  const html = renderToString(app);
  check("サーバーは今の時刻・幅・札の文を決めない", html === "<i>-</i><b>narrow</b>", html);

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/" });
  let width = 375;
  window.matchMedia = (query) => ({ matches: width >= Number(/\d+/.exec(query)[0]), addEventListener() {}, removeEventListener() {} });
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot } = await import("react-dom/client");

  // 控えた HTML を、幅・時刻・TZ の違う端末で開く。最後は札が付く時刻（締切の60分前）を過ぎた端末
  for (const [px, time, zone] of [[375, "18:15", "Asia/Tokyo"], [1440, "18:29", "America/Los_Angeles"], [1440, "20:00", "Asia/Tokyo"]]) {
    process.env.TZ = zone;
    at(time);
    width = px;
    const label = `${px}px・${time}・${zone}`;
    window.document.body.innerHTML = `<div id="root">${html}</div>`;
    const errors = [];
    let root;
    await React.act(async () => {
      root = hydrateRoot(window.document.getElementById("root"), app, { onRecoverableError: (e) => errors.push(e.message) });
    });
    const text = (selector) => window.document.querySelector(selector)?.textContent ?? "";
    check(`${label} で食い違わない`, errors.length === 0, errors.join(" / ").slice(0, 200));
    check(`${label} は hydrate の後、端末の時刻と幅を読む`, text("#root i") === time && text("#root b") === (px >= 1440 ? "wide" : "narrow"), `${text("#root i")} ${text("#root b")}`);
    const shown = Boolean(window.document.querySelector('[data-testid="venue-labels-timing"]'));
    check(`${label} は札が付く前だけ文を出す`, shown === (time < "19:36"), String(shown));
    await React.act(async () => root.unmount());
  }
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
