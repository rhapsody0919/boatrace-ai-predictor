#!/usr/bin/env node
/**
 * トップの生の HTML の本文の会場の一覧が画面の会場カードと同じ「次のレース」を出し、/today の本文が画面の既定（締切前）と同じ行を見せ（過ぎた行は hidden で残す）、CDN の秒数が次の締切で切れる（下限300・上限900）ことを守る。
 * 時刻は固定の値を関数に渡し、実行した時刻に依らない。DB・ネットワークは使わない（fetch を差し替える）。
 */
import assert from "node:assert/strict";
import { createPageHtmlHandler } from "../../api/_lib/pageHtml.js";
import { findNextRace } from "../../src/utils/raceListDisplay.js";

const shell = '<!doctype html><html lang="ja"><head><title>見本</title></head><body>\n    <div id="root"></div>\n  </body></html>';
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon-test", PAGE_HTML_ENABLED: "1" };
const at = (hms) => Date.parse(`2026-12-28T${hms}+09:00`);

const race = (venue, n, start, extra = {}) => ({
  race_id: `2026-12-28-${String(venue).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
  venue_code: venue,
  race_number: n,
  start_time: start,
  cancellation_status: null,
  race_grade: "ippan",
  race_conditions: { race_title: "年末特選", series_day: 3, is_final_day: false },
  race_results: null,
  ...extra,
});
const off = { cancellation_status: "confirmed" };
// 会場2: 2R は中止。会場3: 全部の締切の後（1本は中止）。会場5: 時刻の無いレース。会場7: 全部中止
const RACES = [
  race(2, 1, "10:00:00"), race(2, 2, "11:00:00", off), race(2, 3, "12:10:00"), race(2, 4, "12:40:00"),
  race(3, 1, "09:00:00"), race(3, 2, "09:30:00", off),
  race(5, 1, "10:00:00"), race(5, 2, null),
  race(7, 1, "13:00:00", off),
];

async function call(kind, nowMs, races = RACES) {
  const ok = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => body });
  const fetchImpl = async (url) => {
    const u = decodeURIComponent(String(url));
    if (u.endsWith("/index.html")) return ok(shell);
    if (u.includes("/outer_alert_predictions")) return ok(races.map((r) => ({ race_id: r.race_id, p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] })));
    if (u.includes("/races?")) return ok(races);
    return ok([]);
  };
  const handler = createPageHtmlHandler(kind, { fetchImpl, env, now: () => nowMs, log: () => {} });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method: "GET", url: `/api/page-html/${kind}`, headers: { host: "www.boat-ai.jp" } }, res);
  const sMaxAge = Number(/s-maxage=(\d+)/.exec(res.headers["cache-control"])[1]);
  for (const k of ["cdn-cache-control", "vercel-cdn-cache-control"]) assert.equal(res.headers[k], `max-age=${sMaxAge}`, k);
  return { body: res.body, sMaxAge };
}

// トップ: 画面の会場カードと同じ次のレース（締切ちょうどは過ぎた扱い・中止は飛ばす・時刻の無いレースは残す）
const statuses = (body) => [...body.matchAll(/<li><a href="\/venue\/(\d+)">[^<]*?年末特選 ([^<]*)<\/a>/g)].map((m) => `${m[1]} ${m[2]}`);
const noon = await call("top", at("12:00:00"));
assert.deepEqual(statuses(noon.body), ["2 3日目 次 3R 12:10", "3 全レース終了", "5 3日目 次 2R", "7 全レース中止・順延"]);
assert.ok(!noon.body.includes("締切予定時刻"), "過ぎた 1R の時刻を出さない");
assert.equal(statuses((await call("top", at("12:10:00"))).body)[0], "2 3日目 次 4R 12:40");
assert.equal(statuses((await call("top", at("06:00:00"))).body)[0], "2 3日目 次 1R 10:00");
for (const hhmm of ["06:00", "10:00", "12:00", "12:10", "23:00"]) {
  const screen = findNextRace(RACES.filter((r) => r.venue_code === 2).map((r) => ({ raceNumber: r.race_number, startTime: r.start_time.slice(0, 5), cancellationStatus: r.cancellation_status })), hhmm);
  const want = screen ? `2 3日目 次 ${screen.raceNumber}R ${screen.startTime}` : "2 全レース終了";
  assert.equal(statuses((await call("top", at(`${hhmm}:00`))).body)[0], want, `画面と同じ ${hhmm}`);
}

// /today: 締切前の先頭3件だけを見せ、過ぎた行も全部残す。全部の後は全部の先頭3件
const PICKS = ["09:00", "09:30", "10:00", "12:10", "12:40", "13:00", "13:30"].map((s, i) => race(2, i + 1, `${s}:00`));
const rowsOf = (body) => [...body.matchAll(/<li( hidden)?><a href="\/race\/[^"]*">(\d\d:\d\d) /g)].map((m) => [m[2], !m[1]]);
const shownAt = async (hms) => {
  const rows = rowsOf((await call("today", at(hms), PICKS)).body);
  assert.equal(rows.length, PICKS.length, "行は消さない");
  return rows.filter(([, visible]) => visible).map(([time]) => time);
};
assert.deepEqual(await shownAt("06:00:00"), ["09:00", "09:30", "10:00"]);
assert.deepEqual(await shownAt("10:00:00"), ["12:10", "12:40", "13:00"]);
assert.deepEqual(await shownAt("13:00:00"), ["13:30"]);
assert.deepEqual(await shownAt("14:00:00"), ["09:00", "09:30", "10:00"]);

// CDN の秒数: 次の締切まで。下限300・上限900。締切が無ければ900
for (const kind of ["top", "today"]) {
  const races = kind === "top" ? RACES : PICKS;
  assert.equal((await call(kind, at("12:00:00"), races)).sMaxAge, 600, `${kind}: 12:10 まで`);
  assert.equal((await call(kind, at("12:02:30"), races)).sMaxAge, 450, `${kind}: 秒も引く`);
  assert.equal((await call(kind, at("12:09:00"), races)).sMaxAge, 300, `${kind}: 下限`);
  assert.equal((await call(kind, at("11:00:00"), races)).sMaxAge, 900, `${kind}: 上限`);
  assert.equal((await call(kind, at("22:00:00"), races)).sMaxAge, 900, `${kind}: 締切が残っていない`);
  assert.equal((await call(kind, at("23:59:00"), races)).sMaxAge, 60, `${kind}: 0時は下限より優先`);
}
console.log("verify-page-html-next-race: OK");
