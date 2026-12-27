#!/usr/bin/env node
/**
 * /api/page-html/venue/N の開催の無い日の本文（画面と同じ「開催はありません」・コース別・水面・近い会場・会場の節）を守り、取得の失敗や全場0件を「開催なし」にしない。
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

/** races: その日の races の行（venue_code）。number なら HTTP の失敗 */
const fetchFor = (races) => async (url) => {
  const u = decodeURIComponent(String(url));
  const ok = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => body });
  if (u.endsWith("/index.html")) return ok(shell);
  if (u.includes("/api/page-head/")) return ok(JSON.stringify({ v: 1, kind: "venue", title: "会場", description: "説明", canonical: "https://www.boat-ai.jp/venue/11", jsonLd: [] }));
  if (u.includes("/races?")) {
    assert.ok(u.includes("race_id=like.2026-12-27-*"), "今日の全場の分を読む");
    return typeof races === "number" ? { ok: false, status: races } : ok(races.map((venue_code) => ({ venue_code })));
  }
  return ok([]);
};

async function call(venueCode, races) {
  const handler = createPageHtmlHandler("venue", { fetchImpl: fetchFor(races), env, now: () => NOW, log: () => {} });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method: "GET", url: `/venue/${venueCode}`, headers: { host: "www.boat-ai.jp" } }, res);
  const raw = /<div id="root">(.*)<\/div>\n/s.exec(res.body)?.[1] ?? "";
  return { ...res, raw, text: raw.replace(/<[^>]+>/g, "") };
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

// 開催のある会場（予想の前でも）: 開催なしと言わず、今までの本文のまま
const open = await call(2, [2, 5]);
assert.ok(open.raw.includes("data-raw-body") && !open.text.includes(NO_RACE) && !open.text.includes("コース別成績"));

// 全場が0件（朝の取り込みの前・取り込みの失敗）は「開催なし」と言えない
const unknown = await call(11, []);
assert.ok(unknown.raw.includes("data-raw-body") && !unknown.text.includes(NO_RACE));

// 読めないときは今の外枠のまま・no-store（「開催なし」にしない）
const failed = await call(11, 500);
assert.equal(failed.body, shell);
assert.match(failed.headers["cache-control"], /no-store/);
console.log("verify-page-html-venue-closed: OK");
