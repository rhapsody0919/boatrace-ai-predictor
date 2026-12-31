/**
 * 朝の初期化が読む出走表の札（進入固定・安定板使用）を、会場ごとに1行のログへ残し、「札なし」と「読めない」を分け、取得も戻り値も増やさないことを守る
 *
 * DB にも取得先にも接続しない（保存済みの実ページ）。実行: node scripts/maintenance/verify-morning-race-labels-log.js
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { scrapeVenue } from "../lib/scrapeToJson.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const INDEX = read("../lib/racesInit/__fixtures__/raceindex-01.html");
const NO_LABEL = read("../lib/__fixtures__/raceInfo/racelist-ippan.html");
const STABILIZER = read("../lib/__fixtures__/raceInfo/racelist-preliminary.html");
const PAGE_OF = {
  2: STABILIZER,
  // 進入固定の実ページの見本は無いので、札の字だけを替える
  7: STABILIZER.replace("安定板使用", "進入固定"),
  9: NO_LABEL.replace("title16_titleLabels__add2020", "renamed"),
};

const urls = [];
const lines = [];
const original = console.log;
console.log = (...args) => lines.push(args.join(" "));
let venue;
try {
  venue = await scrapeVenue("2026-09-21", 1, {
    strict: true,
    fetchHtml: async (url) => {
      urls.push(url);
      if (url.includes("/raceindex")) return INDEX;
      return PAGE_OF[new URL(url).searchParams.get("rno")] ?? NO_LABEL;
    },
  });
} finally {
  console.log = original;
}

const logged = lines.filter((l) => l.startsWith("[morning-race-labels] "));
assert.equal(logged.length, 1, "1会場1行");
assert.deepEqual(JSON.parse(logged[0].slice("[morning-race-labels] ".length)), {
  date: "2026-09-21",
  placeCd: 1,
  races: 12,
  labels: { 2: ["安定板使用"], 7: ["進入固定"] },
  unread: [9],
});
assert.equal(urls.filter((u) => u.includes("/racelist")).length, 12, "出走表の取得は1レース1回のまま");
assert.equal(urls.length, 13, "取得は発走時刻の1回と出走表の12回だけ");
assert.ok(venue.races.every((r) => r.racers.length === 6 && !("raceLabels" in r)), "書き込みに渡す形に札を足さない");
console.log("✅ 朝の札のログ: 札あり・札なし・読めないを分け、取得と戻り値は変わらない");
