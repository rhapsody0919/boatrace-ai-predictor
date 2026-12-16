// 守るもの: 選手ページのニュースの日付表示と、掲載から90日を過ぎた記事を出さない境目（89・90・91日。今日を引数で渡し時刻に依らない）
import assert from "node:assert/strict";
import {
  filterFreshNews,
  formatNewsDate,
  newsAgeDays,
  todayJstKey,
} from "../../src/pure/racerNewsDate.js";

assert.equal(formatNewsDate({ published_at: "2026-08-25", created_at: "2026-12-01T00:00:00+00:00" }), "2026年8月25日");
assert.equal(formatNewsDate({ published_at: null, created_at: "2026-11-03T05:00:00+00:00" }), null, "登録日（created_at）は記事の日付ではないので出さない");
assert.equal(filterFreshNews([{ published_at: null, created_at: "2026-12-15T00:00:00+00:00" }], "2026-12-16").length, 0, "published_at が無い記事は、登録が新しくても出さない");
assert.equal(formatNewsDate({ published_at: null, created_at: null }), null);
assert.equal(formatNewsDate({ published_at: "不明" }), null);

const today = "2026-12-16";
const at = (daysAgo) => ({ published_at: new Date(Date.parse(today) - daysAgo * 86400000).toISOString().slice(0, 10) });
assert.equal(newsAgeDays(at(90), today), 90);
assert.equal(filterFreshNews([at(0), at(89), at(90)], today).length, 3, "0・89・90日は出す");
assert.equal(filterFreshNews([at(91)], today).length, 0, "91日は出さない");
assert.equal(filterFreshNews([{ published_at: "2026-08-25" }], today).length, 0, "4か月前の記事は出さない");
assert.equal(filterFreshNews([{ published_at: null, created_at: null }], today).length, 0, "日付不明は出さない");
assert.deepEqual(filterFreshNews(null, today), []);
// 月またぎ・年またぎ
assert.equal(filterFreshNews([{ published_at: "2025-12-31" }], "2026-03-31").length, 1, "90日ちょうど（年またぎ）");
assert.equal(filterFreshNews([{ published_at: "2025-12-31" }], "2026-04-01").length, 0, "91日（年またぎ）");
// JST の日付: UTC 15:00 は JST の翌日
assert.equal(todayJstKey(new Date("2026-12-16T15:00:00Z")), "2026-12-17");
console.log("verify-racer-news-date: OK");
