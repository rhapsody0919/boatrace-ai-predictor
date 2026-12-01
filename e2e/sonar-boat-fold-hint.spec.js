// 龍神ソナーのボート2連率の折り畳みは名を「ボート2連率」だけにし、「差が小さい」の参考の文は
// カードの「?」の中に移す（plan.md §14、G1 束8 R-80、オーナー承認 2026-12-01）
import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

const DATE = "2026-09-22";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    {
      raceId: `${DATE}-09-01`,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "G1",
      raceStage: "準優勝戦",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

async function open(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
    localStorage.setItem("boatai-user:analogy-finder-preview", "1");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await routeAnalogyV16(page, { preview: true });
  await page.route("**/api/analogy/contribution*", (route) =>
    route.fulfill({ json: { available: false, stageMissing: true } }),
  );
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await page.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click();
}

for (const width of [375, 1440]) {
  test(`${width}px: ボート2連率の折り畳みは項目名だけで、参考の文はカードの「?」の中`, async ({ page }) => {
    await open(page, width);
    const fold = page.locator("details.af-details", {
      has: page.locator("[data-testid='analogy-fact-card'][data-key='boat_2']"),
    });
    await expect(fold.locator("> summary")).toHaveText("ボート2連率");
    await expect(fold).not.toContainText("気にしすぎなくてよい項目");
    await fold.locator("> summary").click();
    const card = fold.locator("[data-testid='analogy-fact-card'][data-key='boat_2']");
    await card.locator(".af-q").click();
    await expect(card.locator(".af-card-desc")).toHaveCount(2);
    await expect(card.locator(".af-card-desc").nth(1)).toContainText("モーター（4〜8ポイント）より小さい");
    // レースごとの判定と食い違う結論（気にしすぎなくてよい）は書かず、カードとは別の集め方だと書く（ファン評価 P2）
    await expect(card.locator(".af-card-desc").nth(1)).toContainText("このカードの範囲・着順とは別の集め方の値");
    await expect(card).not.toContainText("気にしすぎ");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
