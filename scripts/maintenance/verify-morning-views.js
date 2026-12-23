// 毎朝の X 投稿の画像の view（scripts/lib/pure/morningViews.js）が材料から4つの画像の HTML（morningImageA.js・morningImageB.js）へ正しい値を渡す（docs/design/morning-post-rebuild）
// 早見表の会場・レース番号の順と印（5・6号艇が両方なら5）・答え合わせの件数が本文（morningPost.js）の数え方と同じ（返還・結果なしを除く）・新人の並び（デビューが新しい順）・優勝戦の注意度の%と段の呼び名。外部接続なし
import assert from "node:assert/strict";
import { answerHtml, sheetHtml } from "../lib/pure/morningImageA.js";
import { finalHtml, rookiesHtml } from "../lib/pure/morningImageB.js";
import { buildMorningPost } from "../lib/pure/morningPost.js";
import { answerViewOf, finalViewOf, rookiesViewOf, sheetViewOf } from "../lib/pure/morningViews.js";

const V = { 2: "戸田", 9: "津", 13: "尼崎", 21: "芦屋" };
const venueName = (c) => V[c];
const levelLabels = { high: "崩れやすい", mid: "中くらい", low: "堅め" }; // 呼ぶ側が src/locales/ja/common.json の inCaution.level から渡す値
const id = (v, r) => `2026-12-21-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const race = (v, rno, start, pct, alertBoats = []) => ({
  race_id: id(v, rno), venue: v, rno, start, pct, level: pct >= 55 ? "high" : pct >= 35 ? "mid" : "low", alertBoats,
});
const rookie = (racer_id, firstRunDate, ...races) => ({
  racer_id, name: `新人${racer_id} 太郎`, grade: "B2", firstRunDate,
  races: races.map(([venue, rno, start, boat]) => ({ race_id: id(venue, rno), venue, rno, start, boat })),
});
const yAlert = (venue, rno, boat, rank, excluded = false) => ({ race_id: id(venue, rno), venue, rno, boat, name: `昨日 選手${rno}`, grade: "A1", rank, excluded });
const yRace = (venue, rno, pct, boat1Rank, counted = true) => ({ race_id: id(venue, rno), venue, rno, pct, boat1Rank, counted });

const material = () => ({
  date: "2026-12-21", sendAt: "08:15", racesTotal: 144,
  races: [
    race(13, 2, "10:41", 58), race(9, 12, "20:00", 30), race(9, 3, "11:27", 82, [6, 5]), race(21, 1, "08:47", 40, [6]),
    race(13, 12, "16:03", 71),
  ],
  alerts: [],
  rookies: [
    rookie(5402, "2025-12-01", [13, 5, "12:30", 6]),
    rookie(5401, "2026-11-20", [9, 3, "11:27", 5], [9, 9, "15:00", 2]),
    rookie(5403, "2026-11-01", [2, 1, "07:00", 4]),
  ],
  yesterday: {
    date: "2026-12-20", complete: true,
    alerts: [yAlert(13, 4, 6, 2), yAlert(2, 1, 5, 7), yAlert(2, 9, 5, null, true), yAlert(9, 5, 6, null)],
    caution: [yRace(13, 3, 60, 1), yRace(2, 7, 70, 5), yRace(2, 2, 66, 2), yRace(9, 8, 58, null, false), yRace(9, 9, 59, null, true)],
  },
  finals: [{
    race_id: id(13, 12), venue: 13, rno: 12, start: "16:03", kind: "g1", title: "G1 テスト記念",
    boats: [6, 5, 4, 3, 2, 1].map((b) => ({ boat: b, name: `艇${b} 選手`, grade: "A1", pWin: b === 1 ? 0.41 : 0.1, meet: [1, 2] })),
  }],
});

// 型1 早見表: 会場コード順・レース番号順、印は両方なら5、件数は材料から
const sv = sheetViewOf(material(), { venueName });
assert.deepEqual([sv.date, sv.weekday, sv.racesTotal, sv.highCount], ["12/21", "月", 144, 3]);
assert.deepEqual(sv.venues.map((v) => v.name), ["津", "尼崎", "芦屋"], "会場コードの順（9・13・21）");
assert.deepEqual(sv.venues[0].cells.map((c) => c.rno), [3, 12], "レース番号の順");
assert.deepEqual(sv.venues[0].cells[0], { rno: 3, start: "11:27", pct: 82, level: "high", alertBoat: 5 }, "5・6号艇が両方なら小さい5");
assert.equal(sv.venues[2].cells[0].alertBoat, 6);
assert.equal(sv.venues[1].cells[0].alertBoat, null);
const sheet = sheetHtml(sv);
assert.match(sheet, /12\/21（月）/);
assert.match(sheet, /<b data-key style="color:#c2410c">3R<\/b>/, "崩れやすいの数が要の数字に入る");
assert.match(sheet, /144R中/);
assert.match(sheet, /<span class="b">5<\/span><b>82<i>%<\/i><\/b><s>11:27<\/s>/, "津3R の印と割合と締切");

// 型2 答え合わせ: 返還（excluded）・結果なし（rank null）のアラートは除く。マスは数えない物を「返」にする
const av = answerViewOf(material(), { venueName });
assert.deepEqual([av.date, av.weekday], ["12/20", "日"]);
assert.deepEqual(av.alerts.map((a) => [a.name, a.rno, a.place]), [["戸田", 1, 7], ["尼崎", 4, 2]], "数えるアラートだけ、会場・レースの順");
assert.deepEqual(av.venues.map((v) => v.name), ["戸田", "津", "尼崎"]);
const refundedOf = (name) => av.venues.find((v) => v.name === name).cells.map((c) => c.refunded);
assert.deepEqual(refundedOf("津"), [true, true], "counted が false も、結果なしも「返」");
assert.deepEqual(refundedOf("戸田"), [false, false]);
const answer = answerHtml(av);
assert.match(answer, /<b data-key>2件中1件<\/b>が3着以内/);
assert.match(answer, /<b data-key>3レース中2レース<\/b>で1号艇が1着を逃した（うち<b>完飛び1レース<\/b>）/);
// 本文の数え方と一致（同じ材料で本文の件数が画像と同じ）
const body = buildMorningPost({ ...material(), alerts: [], finals: [] }, { type: 2, url: "https://x.test/", venueName }).text;
assert.match(body, /アラートAI予想は、結果の出た2件のうち3着以内1件・4着以下1件でした/, "本文も2件（画像の2件と一致）");
assert.match(body, /結果の出た3レースでは、2レースで1号艇が1着を逃し/, "本文も3レース中2レース（画像と一致）");

assert.throws(() => answerViewOf({ ...material(), yesterday: null }, { venueName }), RangeError);

// 型3 新人: デビューが新しい順（月数が小さい順）。全員・全レースを載せ、送る時刻より前のレースも落とさない
const rv = rookiesViewOf(material(), { venueName, cheer: "応援の一言" });
assert.deepEqual(rv.rookies.map((r) => r.name), ["新人5403 太郎", "新人5401 太郎", "新人5402 太郎"], "11/01 と 11/20 は同じ1か月で最初の締切が早い5403 が先、2025-12 は12か月で最後");
assert.equal(rv.dateLabel, "12/21（月）");
assert.equal(rv.today, "2026-12-21");
assert.deepEqual(rv.rookies[1].races, [{ boat: 5, venue: "津", raceNo: 3, closeAt: "11:27" }, { boat: 2, venue: "津", raceNo: 9, closeAt: "15:00" }]);
const rookies = rookiesHtml(rv);
assert.match(rookies, /今日走る新人 3人/);
assert.match(rookies, /応援の一言/);
assert.match(rookies, /津3R<\/span><span class=tm>11:27/);
assert.ok(rookies.indexOf("新人5403") < rookies.indexOf("新人5401") && rookies.indexOf("新人5401") < rookies.indexOf("新人5402"), "HTML の並びも view の順");

// 型4 優勝戦: bigFinal の1つ。注意度は同じレースの pct、段の呼び名は呼ぶ側が渡した物
const fv = finalViewOf(material(), { venueName, levelLabels });
assert.deepEqual([fv.venue, fv.raceNo, fv.closeAt, fv.title, fv.dateLabel], ["尼崎", 12, "16:03", "G1 テスト記念", "12/21（月）"]);
assert.deepEqual(fv.entries.map((e) => e.boat), [1, 2, 3, 4, 5, 6], "艇番の順");
assert.deepEqual(fv.caution, { pct: 71, label: levelLabels.high });
const fin = finalHtml(fv);
assert.match(fin, /尼崎 優勝戦 12R/);
assert.match(fin, /<b>71%<\/b>/, "注意度の%");
assert.ok(fin.includes(levelLabels.high), "段の呼び名");
assert.match(fin, /<b class=pc2>41<small>%<\/small><\/b>/, "1号艇の1着の見込み 41%");
assert.throws(() => finalViewOf({ ...material(), finals: [] }, { venueName, levelLabels }), RangeError, "優勝戦なし");
assert.throws(() => finalViewOf({ ...material(), races: [] }, { venueName, levelLabels }), RangeError, "注意度が材料に無い");

console.log("verify-morning-views: OK");
