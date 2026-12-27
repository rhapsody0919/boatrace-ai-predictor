#!/usr/bin/env node
/**
 * /api/page-html/venue/N の開催の無い日の本文（画面と同じ「開催はありません」・コース別・水面・近い会場・会場の節）を守り、取得の失敗や全場0件を「開催なし」にせず、開催のある会場に読みを足さない。
 * 関数の入口を (req, res) で直に呼ぶ。DB・ネットワークは使わない（fetch を差し替える）。
 */
import assert from "node:assert/strict";
import { createPageHtmlHandler } from "../../api/_lib/pageHtml.js";
import { getJaT } from "../../api/_lib/botPage.js";

const shell = '<!doctype html><html lang="ja"><head><title>見本</title></head><body>\n    <div id="root"></div>\n  </body></html>';
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test", PAGE_HTML_ENABLED: "1" };
const NOW = Date.parse("2026-12-27T03:00:00Z"); // JST 12:00
const t = await getJaT();
const NO_RACE = t("home.noRacesToday");

/** races: その日の races の行（venue_code）。number なら HTTP の失敗。predicted: 朝の予想がある会場。dayReads: 開催の読みの記録 */
const fetchFor = (races, predicted, dayReads) => async (url) => {
  const u = decodeURIComponent(String(url));
  const ok = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => body });
  if (u.endsWith("/index.html")) return ok(shell);
  if (u.includes("/api/page-head/")) return ok(JSON.stringify({ v: 1, kind: "venue", title: "会場", description: "説明", canonical: "https://www.boat-ai.jp/venue/11", jsonLd: [] }));
  const ids = predicted.map((v) => `2026-12-27-${String(v).padStart(2, "0")}-01`);
  if (u.includes("/outer_alert_predictions")) return ok(ids.map((race_id) => ({ race_id, p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] })));
  if (u.includes("/races?") && u.includes("race_id=in.")) return ok(ids.map((race_id) => ({ race_id, venue_code: Number(race_id.slice(11, 13)), race_number: 1, start_time: "13:00:00", cancellation_status: null })));
  if (u.includes("/races?")) {
    dayReads.push(u);
    assert.ok(u.includes("race_id=like.2026-12-27-*"), "今日の全場の分を読む");
    return typeof races === "number" ? { ok: false, status: races } : ok(races.map((venue_code) => ({ venue_code })));
  }
  return ok([]);
};

async function call(venueCode, races, predicted = []) {
  const dayReads = [];
  const logs = [];
  const handler = createPageHtmlHandler("venue", { fetchImpl: fetchFor(races, predicted, dayReads), env, now: () => NOW, log: (l) => logs.push(l) });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method: "GET", url: `/venue/${venueCode}`, headers: { host: "www.boat-ai.jp" } }, res);
  const raw = /<div id="root">(.*)<\/div>\n/s.exec(res.body)?.[1] ?? "";
  return { ...res, dayReads, logs, raw, text: raw.replace(/<[^>]+>/g, "") };
}

// 開催の無い会場（ほかの会場は開催）: 画面にある文とリンクが出る
const closed = await call(11, [2, 5]);
assert.ok(closed.text.includes(NO_RACE), "開催なしの文");
for (const s of ["びわこのコース別成績と特徴（直近1年）", "びわこの1コースの1着率は", "場中", "6コース", "決まり手（全レースのうちの割合）", "逃げ", "水質は淡水", "ボートレースびわこの出走表・結果・データ", "← 会場一覧に戻る"])
  assert.ok(closed.text.includes(s), s);
assert.ok(!closed.text.includes("<nw>") && !closed.text.includes("&lt;nw"), "訳の中の印を残さない");
assert.ok((closed.raw.match(/<a href="\/venue\/\d+">/g) ?? []).length >= 1, "同じ水面の近い会場へのリンク");
assert.ok(closed.raw.includes('<a href="/">'), "会場一覧へのリンク");
assert.ok(!closed.raw.includes('href="/race/'));
console.log(`開催の無い会場の本文: ${[...closed.text].length}字・リンク ${closed.raw.match(/<a /g).length}本`);

// 開催のある会場（朝の予想がある）: 開催の読みを足さない＝読みは今までと同じ。その読みが落ちる状態でも本文は出る
const predicted = await call(2, 500, [2, 5]);
assert.equal(predicted.dayReads.length, 0, "開催のある会場は新しい読みを呼ばない");
assert.match(predicted.raw, /href="\/race\/2026-12-27-02-01/);
assert.ok(!predicted.text.includes(NO_RACE) && !predicted.text.includes("コース別成績"));

// 開催のある会場（予想の前でも）: 開催なしと言わず、今までの本文のまま
const open = await call(2, [2, 5]);
assert.ok(open.raw.includes("data-raw-body") && !open.text.includes(NO_RACE) && !open.text.includes("コース別成績"));

// 全場が0件（朝の取り込みの前・取り込みの失敗）は「開催なし」と言えない
const unknown = await call(11, []);
assert.ok(unknown.raw.includes("data-raw-body") && !unknown.text.includes(NO_RACE));

// 開催の読みが落ちたら「開催なし」にせず、足さない元の本文を出す（本文ごと落とさない）。理由はログに残す
const failed = await call(11, 500);
assert.ok(failed.raw.includes("data-raw-body") && !failed.text.includes(NO_RACE) && !failed.text.includes("コース別成績"));
assert.equal(failed.logs.length, 1);
assert.match(failed.logs[0], /venue_day_unreadable.*HTTP 500/);
console.log("verify-page-html-venue-closed: OK");
