import { test, expect } from "./fixtures.js";

/**
 * イン崩れ注意度の割合「1号艇が1着を逃したのは N%」に「?」を置き、吹き出しに集計期間（2019/4/1〜表の最後の日）と
 * 意味・読み方を出す。下の範囲の文からは期間を外す（M2、plan.md §14「期間は注の文に書かない」、取りまとめ 12/12）。
 * 組み立ては in-caution-card.spec.js と同じ（Edge API と Supabase REST を差し替える）
 */

const DATE = "2026-09-22";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `試験${i}\u3000選手`,
  grade: i === 3 ? "A1" : "B1",
  age: 30,
  winRate: i === 1 ? 4.81 : i === 3 ? 6.93 : 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const inCaution = (level, pct, extra = {}) => ({
  pct,
  n: 34842,
  nonWin: 22634,
  level,
  gapCents: -212,
  band: -5,
  round: "other",
  boat1WinRate: 4.81,
  topOtherBoat: 3,
  topOtherWinRate: 6.93,
  basePct: 45,
  absentBoats: [],
  lowSample: false,
  through: "2026-09-21",
  def: "gapband-r-v1",
  ...extra,
});
const unified = {
  topPick: 1,
  top3: [1, 2, 3],
  confidence: 50,
  // 旧指数は「高い」。新しい段（堅め）と食い違うレースで、AIコピーの出し分けを見る
  volatilityPercentile: 0.95,
  volatilityPercentileIsFallback: false,
  turnPrediction: {
    patterns: [{ technique: "nige", winnerCourse: 1, probability: 0.6 }],
  },
};
const race = (n, ic) => ({
  raceId: `${DATE}-02-${String(n).padStart(2, "0")}`,
  venueCode: 2,
  venue: "戸田",
  raceNumber: n,
  startTime: "23:50",
  cancellationStatus: null,
  entries,
  predictions: { unified },
  inCaution: ic,
  exhibitionData: [],
  result: null,
});
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    race(4, inCaution("high", 65)),
    race(5, inCaution("low", 26)),
    race(
      11,
      inCaution("low", 32, {
        round: "junyu",
        n: 2967,
        gapCents: 24,
        band: 0,
        boat1WinRate: 6.81,
        topOtherWinRate: 6.57,
      }),
    ),
    race(12, inCaution("low", 32, { round: "yusho", n: 1347 })),
  ],
};

const open = (page, n, query = "tab=aiPrediction&caution=1") =>
  page.goto(`/race/${DATE}-02-${String(n).padStart(2, "0")}?${query}`);

test("割合の「?」に集計期間が出て、範囲の文には期間を書かない", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/api/analogy/**", (route) => route.fulfill({ status: 200, json: {} }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await open(page, 4);
  const card = page.locator(".in-caution-card");
  await expect(card).toBeVisible({ timeout: 20000 });
  const range = card.locator(".in-caution-card-range");
  await expect(range).toContainText("全国 34,842件");
  await expect(range).not.toContainText("2019");
  await card.locator(".in-caution-card-figure").getByRole("button", { name: "用語の説明を見る" }).click();
  const note = page.getByRole("note");
  await expect(note).toBeVisible();
  await expect(note).toContainText("集計期間: 2019/4/1〜2026/9/21");
  await expect(note).toContainText("1号艇が1着を逃した割合");
});
