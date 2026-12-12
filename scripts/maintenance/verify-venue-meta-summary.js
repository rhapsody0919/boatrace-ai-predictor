#!/usr/bin/env node
/**
 * 会場ページ（本日分）の ja の description の頭に、1コースの1着率の要約1文（窓の終わりの日・母数・全国・判定）が付き、後ろの今の文が変わらないことを見る。
 *
 * 会場×特徴（「〇〇 競艇 特徴」の検索の抜粋に数字で答える、オーナー 2026-12-04）。高い・低いは全国との差が偶然の幅を超えた会場だけ。
 * 訳していない言語（en 等）には付けない。製品の t（api/_lib/botPage.js の getLocaleT）と getTodayVenuePageMeta を呼ぶだけで、
 * ネットワークにも DB にも接続しない。値は手で作った stats を渡す場面と、src/data/venueSummaryStats.js の場面の両方で見る。
 */
import assert from "node:assert/strict";
import { getLocaleT } from "../../api/_lib/botPage.js";
import { getTodayVenuePageMeta, venueMetaSummary } from "../../src/utils/pageMeta.js";

const ja = await getLocaleT("ja");
const en = await getLocaleT("en");
const ippan = [{ raceGrade: "ippan", raceTitle: "日刊スポーツ杯" }];
const sg = [{ raceGrade: "SG", raceTitle: "第７２回ボートレースメモリアル" }];

// 1. 手で作った stats: 判定の3通り・日付の形（月日の0を付けない）・3桁区切り・小数1桁
const stats = (vs) => ({
  to: "2026-01-05",
  national: { courses: [{ course: 1, rate: 55.5 }] },
  venues: { 3: { races: 1234, vsNational: { course1: vs }, courses: [{ course: 1, rate: 50 }] } },
});
const venue3 = ja("venues.3");
assert.equal(
  venueMetaSummary(ja, 3, stats("lower")),
  `${venue3}の1コース1着率は2026年1月5日までの1年（1,234レース）で50.0%、全国55.5%より低い。`,
);
assert.match(venueMetaSummary(ja, 3, stats("higher")), /全国55\.5%より高い。$/);
assert.match(venueMetaSummary(ja, 3, stats(null)), /全国55\.5%との差ははっきりしない。$/);
assert.equal(venueMetaSummary(ja, 4, stats(null)), null, "値の無い会場は null");

// 2. 製品のデータで: 頭に要約・後ろは今の文のまま（一般戦・節の開催中）
for (const [code, word] of [[2, "より低い。"], [12, "との差ははっきりしない。"], [24, "より高い。"]]) {
  const summary = venueMetaSummary(ja, code);
  assert.ok(summary.endsWith(word), `${code}: ${summary}`);
  const venue = ja(`venues.${code}`);
  const plain = getTodayVenuePageMeta(ja, code, ippan, "ja").description;
  assert.equal(plain, summary + ja("venueRaceList.metaDescription", { venue, series: null }));
  const series = getTodayVenuePageMeta(ja, code, sg, "ja").description;
  assert.ok(series.startsWith(summary) && series.includes("開催中"), `${code} 節: ${series}`);
}

// 3. 訳していない言語には付けない
const enDesc = getTodayVenuePageMeta(en, 12, ippan, "en").description;
assert.equal(enDesc, en("venueRaceList.metaDescription", { venue: en("venues.12"), series: null }));

console.log("OK: verify-venue-meta-summary");
