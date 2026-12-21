import { test, expect } from "./fixtures.js";

/**
 * トップの「レースの AI予想タブで見られること」（2026-12-17）の固定。
 * - ja のトップだけに出し、見出し「ボートレースAI予想」の直下（説明文・データと成績の3行・データの紹介文の次）に置く。言語版には出さない
 * - 見られる物4つと、/today への例のリンク。結果を保証する言い方・的中・回収を書かない
 * - 375px・1440px で横にはみ出さない
 */
test.describe("トップのAI予想タブの説明", () => {
  test.describe.configure({ timeout: 120000 });

  for (const { width, height } of [
    { width: 375, height: 812 },
    { width: 1440, height: 900 },
  ]) {
    test(`${width}px ja: 見出し・4項目・置き場・禁止の語`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      const guide = page.locator(".home-ai-intro .home-ai-intro__aitab");
      await expect(guide).toBeVisible({ timeout: 30000 });
      await expect(guide.locator("h3")).toHaveText("レースの AI予想タブで見られること");
      await expect(guide.locator("li")).toHaveCount(4);
      await expect(guide.locator("a[href='/today#in-caution']")).toHaveCount(1);
      const prev = await guide.evaluate((el) => el.previousElementSibling?.tagName);
      expect(prev).toBe("P");
      for (const word of ["的中", "回収", "必ず", "%"]) {
        await expect(guide).not.toContainText(word);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("言語版のトップには出さない", async ({ page }) => {
    await page.goto("/en/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".home-ai-intro")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".home-ai-intro__aitab")).toHaveCount(0);
  });
});
