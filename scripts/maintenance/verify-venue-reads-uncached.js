#!/usr/bin/env node
/**
 * 会場の画面の読みに、控えを持たず失敗を throw する本体があり、旧い入口の返り（控え・失敗の値）が変わらないことを守る
 *
 * 予想・会場の勝率・公式の札（ADR-0126）。取得は偽の fetch が返す。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-venue-reads-uncached.js
 */
import { createServer } from "vite";

const failures = [];
function check(label, ok, detail = "") {
  if (!ok) failures.push(label);
  console.log([ok ? "OK  " : "FAIL", label, ok ? "" : detail].join(" ").trimEnd());
}
const rejects = (promise) => promise.then(() => false, () => true);

process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
process.env.VITE_SUPABASE_ANON_KEY = "dummy";
console.log = ((log) => (...args) => (/^\[(getPredictions|Cache)/.test(String(args[0])) ? undefined : log(...args)))(console.log);
console.error = () => {};
console.warn = () => {};

const urls = [];
const down = new Set(); // 落とす読み（URL の一部）
const race = { raceId: "2027-01-02-05-01", venueCode: 5, raceNumber: 1, startTime: "18:28:00", entries: [], predictions: {}, volatility: { score: 1 } };
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input?.url ?? input));
  urls.push(url);
  // /api/predictions の上流の失敗には、本物と同じ印のヘッダーを付ける
  if ([...down].some((part) => url.includes(part)))
    return json({ message: "down" }, 503, url.includes("/api/predictions/") ? { "x-sb-relay-upstream": "503" } : {});
  if (/\/api\/predictions\/2027-01-0[678]/.test(url)) return json({ message: "no edge" }, 404);
  // 直の RPC: 01-07 は本文が null、01-08 は本当に0件
  if (url.includes("rest/v1/rpc/") && !down.size) {
    const day = JSON.parse(input?.body ?? init?.body ?? "{}").target_date;
    return json(day === "2027-01-07" ? null : { date: day, races: [] });
  }
  if (url.includes("/api/predictions/")) return json({ races: [race] });
  if (url.includes("rest/v1/venues")) return json([{ code: 5, avg_first_win_rate: 44 }]);
  if (url.includes("rest/v1/race_conditions")) return json([{ race_id: race.raceId, race_labels: ["企画"] }]);
  return json([]);
};
const reads = (part) => urls.filter((url) => url.includes(part)).length;

// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  const { fetchPredictions, getPredictions } = await load("src/services/predictionQueries2.js");
  const { fetchVenueWinRates, fetchVenueWinRateMap } = await load("src/services/core.js");
  const { fetchVenueDayRaceLabels, getVenueDayRaceLabels } = await load("src/services/raceQueries4.js");

  const fresh = await fetchPredictions("2027-01-02");
  await fetchPredictions("2027-01-02");
  check("予想の本体は控えない", reads("/api/predictions/2027-01-02") === 2);
  check("本体の結果に会場の勝率が入る", fresh.races[0].volatility.venueWinRate === 44 && !("venueRatesFailed" in fresh), JSON.stringify(fresh));
  const old = await getPredictions("2027-01-02");
  await getPredictions("2027-01-02");
  check("旧い入口は控える", reads("/api/predictions/2027-01-02") === 3);
  check("旧い入口と本体の結果は同じ", JSON.stringify(old.races) === JSON.stringify(fresh.races));

  down.add("rest/v1/venues");
  const partial = await fetchPredictions("2027-01-03");
  check("勝率だけの失敗は投げず、印を付ける", partial.venueRatesFailed === true && partial.races[0].volatility.venueWinRate === null, JSON.stringify(partial));
  check("勝率の本体は失敗を throw", await rejects(fetchVenueWinRates()));
  check("勝率の旧い入口は空を返す", JSON.stringify(await fetchVenueWinRateMap()) === "{}");
  down.clear();

  down.add("/api/predictions/");
  urls.length = 0;
  check("上流の失敗は本体が throw", await rejects(fetchPredictions("2027-01-04")));
  check("上流の失敗では直の RPC を呼ばない", reads("rest/v1/rpc") === 0, urls.join());
  const failedOld = await getPredictions("2027-01-05");
  check("旧い入口は失敗を値で返す", failedOld.fetchFailed === true && failedOld.races.length === 0 && failedOld.date === "2027-01-05");
  down.clear();
  down.add("rest/v1/rpc");
  check("口が使えず直の RPC も失敗なら、本体は throw", await rejects(fetchPredictions("2027-01-06")));
  down.clear();
  check("直の RPC の本文が null なら、本体は throw", await rejects(fetchPredictions("2027-01-07")));
  const nullOld = await getPredictions("2027-01-07");
  check("直の RPC の本文が null なら、旧い入口は取得の失敗", nullOld.fetchFailed === true, JSON.stringify(nullOld));
  const empty = await getPredictions("2027-01-08");
  check("直の RPC が0件を返した日は、失敗にしない", empty.races.length === 0 && !empty.fetchFailed, JSON.stringify(empty));
  check("旧い入口は失敗を控えない", (await getPredictions("2027-01-05")).races.length === 1);

  const labels = await fetchVenueDayRaceLabels("2027-01-02-05");
  await getVenueDayRaceLabels("2027-01-02-05");
  await getVenueDayRaceLabels("2027-01-02-05");
  check("公式の札: 本体は控えず、旧い入口は控える", reads("rest/v1/race_conditions") === 2 && labels[0].race_labels[0] === "企画");
  const asked = urls.find((url) => url.includes("rest/v1/race_conditions")) ?? "";
  check("公式の札は、その日の会場の1〜12R だけ読む", asked.includes("race_id=gte.2027-01-02-05-01") && asked.includes("race_id=lte.2027-01-02-05-12"), asked);
  down.add("rest/v1/race_conditions");
  check("公式の札の失敗は、本体も旧い入口も throw", (await rejects(fetchVenueDayRaceLabels("2027-01-02-06"))) && (await rejects(getVenueDayRaceLabels("2027-01-02-06"))));
} finally {
  await vite.close();
}
process.exit(failures.length ? 1 : 0);
