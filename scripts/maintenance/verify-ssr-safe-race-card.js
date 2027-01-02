#!/usr/bin/env node
/**
 * レースの札の締切の秒読みと受付の印が、端末の今を HTML に焼き込まず、hydrate で食い違わないことを守る
 *
 * ページを要求ごとに HTML にする下準備。サーバー（TZ=UTC）で描いた HTML を、時計と TZ の違う端末（jsdom）で hydrate する。
 * DB・.env は要らない。使い方: node scripts/maintenance/verify-ssr-safe-race-card.js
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
  const { MemoryRouter } = await import("react-router-dom");
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  const RaceCard = (await load("src/components/race/RaceCard.jsx")).default;
  const VenueRaceBlock = (await load("src/components/venue/VenueRaceBlock.jsx")).default;
  const { deriveRaceCardState } = await load("src/components/race/RaceCardState.jsx");
  const RaceDeadlineCountdown = (await load("src/components/race/RaceDeadlineCountdown.jsx")).default;

  const race = { id: "2027-01-02-12-08", raceNumber: 8, startTime: "18:28", venue: "住之江", rawData: {} };
  const parts = [
    ["会場のレースの塊", h(VenueRaceBlock, { race, raceHref: "/race/x", nowHHMM: null })],
    ["レースの札", h(RaceCard, { race, raceHref: "/race/x" })],
    ["締切の秒読み", h(RaceDeadlineCountdown, { raceId: race.id, startTime: race.startTime })],
  ];

  // サーバーと同じ: window・document・localStorage を置かない。関数は UTC で動く
  process.env.TZ = "UTC";
  at("18:15");
  const rendered = parts.map(([label, part]) => {
    const app = h(MemoryRouter, null, part);
    return { label, app, html: renderToString(app) };
  });
  for (const { label, html } of rendered)
    check(`${label}の HTML に秒読みと受付の印を焼き込まない`, !/race-deadline-countdown|締切まで|deadlineCountdown|closingSoon|race-card__deadline/.test(html), html.slice(0, 200));
  check("今が分からない時は受付の状態を決めない", deriveRaceCardState(race, null, null).deadlineStatus === null);
  check("今を渡せば受付の状態を決める", deriveRaceCardState(race, "18:15", new Date()).deadlineStatus !== null);

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/" });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot } = await import("react-dom/client");

  // 控えた HTML を、直後・締切の直前・締切の後に、別の TZ の端末で開く
  for (const [time, zone] of [["18:16", "Asia/Tokyo"], ["18:26", "America/Los_Angeles"], ["19:00", "Asia/Tokyo"]]) {
    process.env.TZ = zone;
    at(time);
    for (const { label, app, html } of rendered) {
      window.document.body.innerHTML = `<div id="root">${html}</div>`;
      const errors = [];
      let root;
      await React.act(async () => {
        root = hydrateRoot(window.document.getElementById("root"), app, { onRecoverableError: (e) => errors.push(e.message) });
      });
      check(`${label}は ${time}（${zone}）の端末で食い違わない`, errors.length === 0, errors.join(" / ").slice(0, 200));
      const countdown = window.document.querySelectorAll(".race-deadline-countdown").length;
      check(`${label}は hydrate の後、締切の前だけ秒読みが出る`, countdown === (time < race.startTime ? 1 : 0), String(countdown));
      await React.act(async () => root.unmount());
    }
  }
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
