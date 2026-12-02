import { test, expect } from "./fixtures.js";

/**
 * トップの「ボートレースのデータ分析で見られること」の節（2026-12-02、11月のコアアップデートからの回復の手1）の固定。
 *
 * - ja のトップだけに出し、言語版（/en/）には出さない（行き先が ja 専用のページ）
 * - 置き場は AI 説明の節の中、紹介文の後・「この2つで確かめる」の前
 * - 行き先は既存のページ5つ（データ分析・本日のデータ一覧・会場の欄・過去の結果・選手一覧）で、接頭辞を付けない
 * - 予想・的中・回収の語と % を出さない（seo-marketer の審査 2026-12-02）
 * - 375px で横にはみ出さない
 */

const EXPECTED_HREFS = [
  "/winning-technique",
  "/today",
  "#today-venues",
  "/races",
  "/racers",
];

test.describe("トップのデータの入口の節", () => {
  test.describe.configure({ timeout: 120000 });

  for (const { width, height } of [
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    test(`${width}px ja: 見出し・行き先5つ・置き場・禁止の語`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      const guide = page.locator(".home-ai-intro .home-ai-intro__data");
      await expect(guide).toBeVisible({ timeout: 30000 });
      await expect(guide.locator("h3")).toHaveText(
        "ボートレースのデータ分析で見られること",
      );

      const hrefs = await guide
        .locator("a[href]")
        .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
      expect(hrefs).toEqual(EXPECTED_HREFS);
      await expect(guide.locator("li")).toHaveCount(EXPECTED_HREFS.length);
      for (const li of await guide.locator("li").all()) {
        await expect(li.locator("span")).not.toHaveText("");
      }

      // 紹介文の後、「この2つで確かめる」の前
      const neighbors = await guide.evaluate((el) => ({
        prev: el.previousElementSibling?.className ?? null,
        next: el.nextElementSibling?.className ?? null,
      }));
      expect(neighbors).toEqual({
        prev: "home-ai-intro__tools-intro",
        next: "home-ai-intro__check",
      });

      for (const word of ["予想", "的中", "回収", "買い目", "本命", "%", "競艇"]) {
        await expect(guide).not.toContainText(word);
      }

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("言語版のトップには出さない", async ({ page }) => {
    await page.goto("/en/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".home-ai-intro")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".home-ai-intro__data")).toHaveCount(0);
  });
});
