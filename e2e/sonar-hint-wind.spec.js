import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

/**
 * 龍神ソナーの差がつく材料の「今日の風（・波）に近いレースでは」の見出しの「?」（オーナー承認 12/10 の型:
 * 意味 → 集計期間 → 読み方）。期間は会場の全レース（VA）の facts の period（録画では 2019-04-01〜2026-09-26）。
 * 見出しの下の注（風で分けている・波で分けると少ない 等）は画面に残す（「?」へ移すのは既存の試験の期待が変わる）
 */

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

test("風・波の見出しの末の「?」に、意味・集計期間・読み方が出る", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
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
  const section = page.getByRole("region", { name: /龍神ソナー/ });
  const after = section.getByRole("button", { name: "展示後（直前情報も）" });
  if (await after.count()) await after.click();

  const button = section.locator(".af-wind h3 .term-hint__button");
  await button.click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toBeVisible();
  await expect(pop).toContainText("風・波に近いレースとは");
  await expect(pop).toContainText("集計期間: 2019/4/1〜2026/9/26");
  await expect(pop).toContainText("追い風・向かい風は区別しない");
});
