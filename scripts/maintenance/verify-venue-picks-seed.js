#!/usr/bin/env node
/**
 * 会場ページの AI の見込みが会場で絞って読まれ、サーバーの種が最初の hydrate にだけ使われることを守る
 *
 * 取得は偽の fetch が返す。DB・.env は要らない。使い方: node scripts/maintenance/verify-venue-picks-seed.js
 */
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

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
process.env.TZ = "UTC";
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
process.env.VITE_SUPABASE_ANON_KEY = "dummy";

const urls = [];
let down = false;
const raceId = "2027-01-02-05-01";
const tables = {
  outer_alert_predictions: [{ race_id: raceId, p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1] }],
  races: [{ race_id: raceId, venue_code: 5, race_number: 1, start_time: "18:28:00", cancellation_status: null }],
};
globalThis.fetch = async (input) => {
  const url = decodeURIComponent(String(input?.url ?? input));
  urls.push(url);
  if (down) return new Response('{"message":"down"}', { status: 500 });
  const table = /rest\/v1\/(\w+)/.exec(url)?.[1];
  return new Response(JSON.stringify(tables[table] ?? []), { status: 200, headers: { "content-type": "application/json" } });
};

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
  const { getAiPicksDay } = await load("src/services/predictionQueries5.js");
  const { venuePicksOf } = await load("src/pure/todayAiPicks.js");
  const { HydrationSeedContext } = await load("src/hooks/useHydrationSeed.js");
  const VenueRacePicks = (await load("src/components/venue/VenueRacePicks.jsx")).default;

  const day = await getAiPicksDay("2027-01-02", { venueCode: 5 });
  check("会場を渡すと、その会場のレースだけ読む", urls[0].includes("race_id=like.2027-01-02-05-%"), urls[0]);
  urls.length = 0;
  await getAiPicksDay("2027-01-02");
  check("会場を渡さない呼び手（トップ等）は今までどおり全場", !urls[0].includes("like."), urls[0]);

  const picks = venuePicksOf(day);
  check("種は JSON にしても変わらない", JSON.stringify(JSON.parse(JSON.stringify(picks))) === JSON.stringify(picks) && picks.items.length === 1);
  const absentDay = { ...day, absentRaceIds: new Set([raceId, "2027-01-02-05-02"]), races: new Map([...day.races, ["2027-01-02-05-02", { cancelled: true }]]) };
  check("欠場で出さないレースを種に入れる（中止は数えない）", JSON.stringify(venuePicksOf(absentDay).absent) === JSON.stringify([raceId]));

  const app = (seed) =>
    h(HydrationSeedContext.Provider, { value: seed }, h(MemoryRouter, null, h(VenueRacePicks, { raceId, raceHref: "/race/x", finished: false })));
  const html = renderToString(app({ picks }));
  check("サーバーは種の見込みの値を HTML に描く", /1号艇 1着の見込み 40%/.test(html), html.slice(0, 300));

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/venue/5" });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot, createRoot } = await import("react-dom/client");
  console.error = () => {};
  down = true; // 引き継いだ後の読み直しは失敗させる

  const mount = async (seededHtml, seed) => {
    window.document.body.innerHTML = `<div id="root">${seededHtml ?? ""}</div>`;
    const container = window.document.getElementById("root");
    const errors = [];
    let root;
    await React.act(async () => {
      if (seededHtml === null) {
        root = createRoot(container);
        root.render(app(seed));
      } else root = hydrateRoot(container, app(seed), { onRecoverableError: (e) => errors.push(e.message) });
    });
    // 取得の失敗が画面に届くまで待つ
    for (let i = 0; i < 20; i += 1) await React.act(() => new Promise((done) => setTimeout(done, 50)));
    const seen = { errors, html: container.innerHTML };
    await React.act(async () => root.unmount());
    return seen;
  };

  const later = await mount(null, { picks });
  check("hydrate の後に出る部品（画面の中の移動）は種を使わない", !/1号艇 1着の見込み 40%/.test(later.html) && later.html.includes("読み込めません"), later.html.slice(0, 300));
  const hydrated = await mount(html, { picks });
  check("種のある HTML は食い違わない", hydrated.errors.length === 0, hydrated.errors.join(" / ").slice(0, 200));
  check("読み直しに失敗しても、種で出した値を消さない", /1号艇 1着の見込み 40%/.test(hydrated.html), hydrated.html.slice(0, 300));
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
