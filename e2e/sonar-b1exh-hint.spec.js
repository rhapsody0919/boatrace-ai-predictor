// 龍神ソナーの展開シナリオ STEP3 の「ⓘ 1号艇は展示タイムが速く出やすい」は画面の1行をやめ、展示後は「今日の1号艇」の
// 「?」、展示前も読めるよう STEP3 の見出しの「?」の頭に置く（plan.md §14、G1 束9、取りまとめの判断 2026-12-01）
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
  return page.getByRole("region", { name: /龍神ソナー/ });
}

for (const width of [375, 1440]) {
  test(`${width}px: 1号艇の展示タイムの注記は画面の1行でなく「今日の1号艇」と STEP3 の見出しの「?」`, async ({ page }) => {
    const section = await open(page, width);
    await section.getByRole("tab", { name: "展開シナリオ" }).click();
    await section.locator("#af-pat-kado").click();
    const s3 = section.locator("#af-scn-s3");
    const box = s3.getByTestId("analogy-attack-box").last();
    await expect(box).toBeVisible();
    await expect(box.locator(".af-atk-inote")).toHaveCount(0);
    // 展示後: 「今日の1号艇」の行の「?」で開く
    const sep = box.locator(".af-atk-sep");
    await expect(sep).toContainText("今日の1号艇");
    await sep.locator(".af-ibtn").click();
    await expect(box.locator(".af-scn-tip")).toContainText("1号艇は展示タイムが速く出やすい");
    // STEP3 の見出しの「?」の頭にもある（展示前はここだけで読む）
    await s3.locator("h3 .term-hint__button").click();
    await expect(page.locator(".term-hint__popover")).toContainText("1号艇は展示タイムが速く出やすい");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
