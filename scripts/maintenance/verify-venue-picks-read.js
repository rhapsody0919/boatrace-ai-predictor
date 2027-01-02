#!/usr/bin/env node
/**
 * 会場ページの AI の見込みが会場で絞って1回だけ読まれ、鍵・引数が URL と時刻から決まり、出力が JSON のままであることを守る
 *
 * 取得は偽の fetch が返す。DB・.env は要らない。使い方: node scripts/maintenance/verify-venue-picks-read.js
 */
import { mock } from "node:test";
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-02T12:00:00+09:00") });
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
process.env.VITE_SUPABASE_ANON_KEY = "dummy";

const urls = [];
const races = ["01", "02"].map((n) => `2027-01-02-05-${n}`);
const tables = {
  outer_alert_predictions: races.map((race_id) => ({ race_id, p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1] })),
  races: races.map((race_id, i) => ({ race_id, venue_code: 5, race_number: i + 1, start_time: "18:28:00", cancellation_status: null })),
  exhibition_data: [{ race_id: races[1], boat_number: 2, is_absent: true }],
};
globalThis.fetch = async (input) => {
  const url = decodeURIComponent(String(input?.url ?? input));
  urls.push(url);
  const table = /rest\/v1\/(\w+)/.exec(url)?.[1];
  return new Response(JSON.stringify(tables[table] ?? []), { status: 200, headers: { "content-type": "application/json" } });
};
const predictionReads = () => urls.filter((url) => url.includes("outer_alert_predictions"));

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  await load("src/i18n.js");
  const { venuePicksRead, getAiPicksDay } = await load("src/services/predictionQueries5.js");
  const VenueRacePicks = (await load("src/components/venue/VenueRacePicks.jsx")).default;

  const late = new Date("2027-01-02T15:30:00Z"); // JST では翌日
  check("日付の無い URL は、渡した時刻の JST の日", JSON.stringify(venuePicksRead.args("/venue/5", late)) === '{"date":"2027-01-03","venueCode":5}');
  check("日付のある URL はその日", venuePicksRead.args("/venue/12/2026-12-05/", late).date === "2026-12-05");
  check("会場でない URL には読みが無い", venuePicksRead.args("/race/2027-01-02-05-01", late) === null);
  const args = { date: "2027-01-02", venueCode: 5 };
  check("鍵は会場と日で決まる", venuePicksRead.key(args) === "ai-picks-venue:2027-01-02-05", venuePicksRead.key(args));

  const out = await venuePicksRead.load(args);
  check("会場のレースだけ読む", predictionReads()[0].includes("race_id=like.2027-01-02-05-%"), predictionReads()[0]);
  check("出力は JSON にしても変わらない", JSON.stringify(JSON.parse(JSON.stringify(out))) === JSON.stringify(out) && out.items.length === 1);
  check("欠場の艇がいるレースは外して、理由の一覧に入れる", out.items[0].race_id === races[0] && out.absent.join() === races[1] && out.absentFailed === false, JSON.stringify(out));
  urls.length = 0;
  await getAiPicksDay("2027-01-02");
  check("会場を渡さない呼び手（トップ等）は今までどおり全場", !predictionReads()[0].includes("like."), predictionReads()[0]);

  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM('<!doctype html><body><div id="root"></div></body>', { url: "http://localhost/venue/5" });
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage", "Node", "HTMLElement"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const React = await import("react");
  const h = React.createElement;
  const { createRoot } = await import("react-dom/client");
  const { MemoryRouter } = await import("react-router-dom");
  urls.length = 0;
  const container = window.document.getElementById("root");
  const root = createRoot(container);
  await React.act(async () => {
    root.render(h(MemoryRouter, null, races.map((raceId) => h(VenueRacePicks, { key: raceId, raceId, raceHref: "/race/x", finished: false }))));
  });
  for (let i = 0; i < 20; i += 1) await React.act(() => new Promise((done) => setTimeout(done, 50)));
  check("画面は会場で絞った読みを、全レースで1回だけ使う", predictionReads().length === 1 && predictionReads()[0].includes("like."), predictionReads().join(" "));
  check("画面は見込みと欠場の理由を出す", container.innerHTML.includes("1着の見込み 40%") && container.textContent.includes("欠場の艇がいるため"), container.textContent.slice(0, 200));
  await React.act(async () => root.unmount());
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
