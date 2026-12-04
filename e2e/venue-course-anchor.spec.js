// 会場ページを #venue-course-section つきで開くと、次のレースでなく「コース別成績と特徴」の節に着く
// （/my の「会場の進入コース別1着率」の「詳しく →」の行き先。ファン評価 #4236 の P2）
import { test, expect } from "./fixtures.js";

test("#venue-course-section で開くと節がヘッダーのすぐ下に来る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/venue/12#venue-course-section", { waitUntil: "domcontentloaded" });
  const section = page.locator("[data-testid='venue-course-section']");
  await expect(section).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => {
    const header = await page.locator(".app-header").evaluate((el) => el.getBoundingClientRect().height);
    const top = await section.evaluate((el) => el.getBoundingClientRect().top);
    return Math.abs(top - header - 8) <= 24;
  }, { timeout: 10000 }).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
});
