#!/usr/bin/env node
/**
 * 検索に載せる判定の hasNews が、画面に出るニュース（掲載から90日以内）と同じ数え方で、
 * ページ側（buildIndexInput）とサイトマップ側（racerSitemapEntry）の両方に効くことを、89・90・91日の境目で守る。
 * 崩れると、画面にニュースが無い選手が index のまま残る、またはページとサイトマップで載る選手がずれる。
 */
import assert from "node:assert/strict";
import { buildIndexInput } from "../../src/pages/RacerProfileMeta.js";
import { isRacerIndexable } from "../../src/utils/racerIndexPolicy.js";
import { racerSitemapEntry, freshNewsRacerIdsOf } from "../lib/sitemapRacerPages.js";

const TODAY = "2026-12-16";
const SINCE = "2026-11-16";
const daysAgo = (n) => new Date(Date.parse(TODAY) - n * 86400000).toISOString().slice(0, 10);
const news = (n) => ({ racer_id: "1", published_at: `${daysAgo(n)}T09:00:00+09:00` });
// 級が A1 でも現役でもない選手（ニュースだけが載る理由になる）
const noLatest = new Map();

for (const [age, expected] of [[0, true], [89, true], [90, true], [91, false]]) {
  const page = isRacerIndexable(buildIndexInput({ news: [news(age)], profile: {} }, SINCE, TODAY));
  assert.equal(page, expected, `ページ側: 掲載から${age}日の記事だけの選手の index は ${expected}`);

  const fresh = freshNewsRacerIdsOf([news(age)], TODAY);
  const entry = racerSitemapEntry("1", new Map([["1", daysAgo(age)]]), noLatest, SINCE, fresh);
  assert.equal(entry !== null, expected, `サイトマップ側: 掲載から${age}日の記事だけの選手の掲載は ${expected}`);
}

// 古い記事と新しい記事が混ざるなら、新しい1件で載る。記事なし・日付不明は載せない
assert.equal(freshNewsRacerIdsOf([news(200), news(10)], TODAY).has("1"), true, "新しい記事が1件あれば載る");
assert.equal(freshNewsRacerIdsOf([{ racer_id: "1", published_at: null }], TODAY).has("1"), false, "日付不明は数えない");
// published_at が空の記事は、created_at が今日でも画面（filterFreshNews）は出さない。ページ側もサイトマップ側も同じく数えない
const undated = { racer_id: "1", published_at: null, created_at: `${TODAY}T00:00:00+00:00` };
assert.equal(freshNewsRacerIdsOf([undated], TODAY).has("1"), false, "published_at が空なら created_at が新しくても、サイトマップ側は数えない");
assert.equal(isRacerIndexable(buildIndexInput({ news: [undated], profile: {} }, SINCE, TODAY)), false, "published_at が空なら created_at が新しくても、ページ側は数えない");
assert.equal(freshNewsRacerIdsOf([], TODAY).size, 0);
assert.equal(isRacerIndexable(buildIndexInput({ news: [], profile: {} }, SINCE, TODAY)), false, "記事なし・A1 でない選手は載せない");

// 画面の記事が無くても、現役の A1 は従来どおり載る（isRacerIndexable は変えない）
const latest = new Map([["1", { race_id: `${daysAgo(3)}-01-01`, grade: "A1" }]]);
assert.notEqual(racerSitemapEntry("1", new Map([["1", daysAgo(300)]]), latest, SINCE, new Set()), null, "古い記事だけでも現役の A1 は載る");

console.log("OK: hasNews は画面と同じ90日で、ページ側・サイトマップ側の両方に効く（89・90・91日の境目）");
