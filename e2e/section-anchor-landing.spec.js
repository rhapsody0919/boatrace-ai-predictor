// 会場ページ・選手ページを節の印（#…）つきで開くと、その節がヘッダーのすぐ下に来る
// （/my の「会場の進入コース別1着率」「選手の進入コース別成績」の「詳しく →」の行き先。ファン評価 #4236 の P2）
import { test, expect } from "./fixtures.js";

// 節の上端がヘッダーのすぐ下（8px の余白、揺れは ±24px まで）に来るまで待つ
const expectLandedAt = async (page, section) => {
  await expect.poll(async () => {
    const header = await page.locator(".app-header").evaluate((el) => el.getBoundingClientRect().height);
    const top = await section.evaluate((el) => el.getBoundingClientRect().top);
    return Math.abs(top - header - 8) <= 24;
  }, { timeout: 10000 }).toBe(true);
};

test("#venue-course-section で開くと節がヘッダーのすぐ下に来る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/venue/12#venue-course-section", { waitUntil: "domcontentloaded" });
  const section = page.locator("[data-testid='venue-course-section']");
  await expect(section).toBeVisible({ timeout: 30000 });
  await expectLandedAt(page, section);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
});

test("選手ページを #racer-course-section で開くと進入コース別成績の節がヘッダーのすぐ下に来る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/racer/4320#racer-course-section", { waitUntil: "domcontentloaded" });
  const section = page.locator("#racer-course-section");
  await expect(section).toBeVisible({ timeout: 30000 });
  await expectLandedAt(page, section);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(800);
});
