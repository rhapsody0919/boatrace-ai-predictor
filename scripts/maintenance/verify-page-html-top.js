#!/usr/bin/env node
/**
 * トップの生の HTML の本文に、画面が出している会場の一覧（節名・日目・締切・中止）と説明・入口のリンクが予想の有無に依らず出ること、読みは races の1回だけ増え、読めなくても本文を落とさないことを守る。
 * 関数の入口を (req, res) で直に呼ぶ。DB・ネットワークは使わない（fetch を差し替える）。
 */
import assert from "node:assert/strict";
import { createPageHtmlHandler } from "../../api/_lib/pageHtml.js";
import { getJaT } from "../../api/_lib/botPage.js";
import { getVenueSeriesDayLabel } from "../../src/utils/seriesDayLabel.js";

const shell = '<!doctype html><html lang="ja"><head><title>見本</title></head><body>\n    <div id="root"></div>\n  </body></html>';
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test", PAGE_HTML_ENABLED: "1" };
const NOW = Date.parse("2026-12-27T21:00:00Z"); // JST 12/28 06:00
const t = await getJaT();

const race = (venue, n, extra = {}, cond = {}) => ({
  race_id: `2026-12-28-${String(venue).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
  venue_code: venue,
  race_number: n,
  start_time: `${String(8 + n).padStart(2, "0")}:47:00`,
  cancellation_status: null,
  race_grade: "ippan",
  race_conditions: { race_title: "年末特選", series_day: 3, is_final_day: false, ...cond },
  race_results: null,
  ...extra,
});
// 会場2: 1R は中止（結果なし）。会場3: 1R は confirmed でも結果あり。会場5: SG の初日・節名に記号。会場7: 全部中止
const RACES = [
  race(2, 2),
  race(2, 1, { cancellation_status: "confirmed" }),
  race(3, 1, { cancellation_status: "confirmed", race_results: { rank1: 1 } }, { is_final_day: true }),
  race(5, 1, { race_grade: "SG" }, { race_title: "　グランプリ<b>　", series_day: 1 }),
  race(7, 1, { cancellation_status: "confirmed", race_conditions: null }),
];

const fetchFor = ({ predicted = [], races = RACES, fail = null, reads }) => async (url) => {
  const u = decodeURIComponent(String(url));
  const ok = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => body });
  if (u.endsWith("/index.html")) return ok(shell);
  if (u.includes("/outer_alert_predictions")) return ok(predicted.map((r) => ({ race_id: r.race_id, p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] })));
  if (u.includes("/races?") && u.includes("race_id=in.")) return ok(predicted);
  if (u.includes("/races?")) {
    reads.push(u);
    if (fail === "status") return { ok: false, status: 500 };
    if (fail === "body") return { ok: true, status: 200, json: async () => { throw new Error("The operation was aborted due to timeout"); } };
    return ok(races);
  }
  return ok([]);
};

async function call(options = {}) {
  const reads = [];
  const logs = [];
  const handler = createPageHtmlHandler("top", { fetchImpl: fetchFor({ ...options, reads }), env, now: () => NOW, log: (l) => logs.push(l) });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method: "GET", url: "/api/page-html/top", headers: { host: "www.boat-ai.jp" } }, res);
  const raw = /<div id="root">(.*)<\/div>\n/s.exec(res.body)?.[1] ?? "";
  return { raw, headers: res.headers, reads, logs };
}
const venueLinks = (raw) => [...raw.matchAll(/<li><a href="(\/venue\/\d+)">([^<]*)<\/a><\/li>/g)].map((m) => `${m[1]} ${m[2]}`);
const ALWAYS = ["龍神レーダーのボートレースAI予想", t("home.aiIntro.lead"), 'href="/winning-technique"', 'href="/today"', 'href="/races"', 'href="/racers"', 'href="/accuracy"', 'href="/blog"'];

const morning = await call();
assert.equal(morning.reads.length, 1, "races の読みは1回");
assert.ok(morning.reads[0].includes("race_id=like.2026-12-28-*"));
assert.ok(morning.raw.includes("24会場の開催状況"));
assert.deepEqual(venueLinks(morning.raw), [
  "/venue/2 戸田 年末特選 3日目 2R 締切予定時刻 10:47",
  "/venue/3 江戸川 年末特選 最終日 1R 締切予定時刻 09:47",
  "/venue/5 多摩川 SG グランプリ&lt;b&gt; 初日 1R 締切予定時刻 09:47",
  "/venue/7 蒲郡 全レース中止・順延",
]);
for (const s of ALWAYS) assert.ok(morning.raw.includes(s), s);
assert.ok(!morning.raw.includes('href="/race/'), "時刻で古くなるレースの行は置かない");
assert.ok(!morning.raw.includes("今日の AI予想"), "予想の行は後から");

// 予想が入った後: 一覧と説明はそのまま、件数の節が間に入る。読みは同じ1回
const withPicks = await call({ predicted: [{ ...race(2, 2), start_time: "10:47:00" }] });
assert.equal(withPicks.reads.length, 1);
assert.deepEqual(venueLinks(withPicks.raw).slice(0, 4), venueLinks(morning.raw));
assert.ok(withPicks.raw.indexOf("24会場の開催状況") < withPicks.raw.indexOf("今日の AI予想") && withPicks.raw.indexOf("今日の AI予想") < withPicks.raw.indexOf(ALWAYS[0]));
for (const s of ALWAYS) assert.ok(withPicks.raw.includes(s), s);

// races が0件・読めないときは一覧だけ抜く（200・CDN に置く）。読めない理由はログに残す
const none = await call({ races: [] });
assert.ok(!none.raw.includes("24会場の開催状況") && none.logs.length === 0);
for (const s of ALWAYS) assert.ok(none.raw.includes(s), s);
for (const fail of ["status", "body"]) {
  const r = await call({ fail });
  assert.equal(r.raw, none.raw, fail);
  assert.match(r.headers["cache-control"], /s-maxage=900/);
  assert.match(r.logs.join(), /day_races_unreadable/);
}

// 日目は画面の関数（getVenueSeriesDayLabel）と同じ値
for (const series_day of [null, 1, 2, 6]) {
  for (const is_final_day of [null, false, true]) {
    for (const cancelled of [false, true]) {
      const status = cancelled ? "confirmed" : null;
      const r = await call({ races: [race(2, 1, { cancellation_status: status }, { series_day, is_final_day })] });
      const want = getVenueSeriesDayLabel([{ seriesDay: series_day, isFinalDay: is_final_day, cancellationStatus: status }], t);
      const tail = cancelled ? "全レース中止・順延" : "1R 締切予定時刻 09:47";
      assert.deepEqual(venueLinks(r.raw), [`/venue/2 ${["戸田", "年末特選", want, tail].filter(Boolean).join(" ")}`]);
    }
  }
}
console.log("verify-page-html-top: OK");
