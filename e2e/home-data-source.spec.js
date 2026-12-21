import { test, expect } from "./fixtures.js";

/**
 * トップの「データの出どころ・集計の期間・分析の限界」の表（2026-12-06、11月のコアアップデートからの回復の打ち手 C）の固定。
 *
 * - ja のトップだけに出し、言語版（/en/）には出さない
 * - 置き場は AI 説明の節の終わり、よくある質問の後・運営者の行の前（確かめ方の流れを切らない。visual-designer 2026-12-06）
 * - 札と本文の dl で4行: 出どころ・取り込み・集計の期間・分析の限界
 * - 限界の行に「結果を保証するものではありません」を入れる
 * - 375px で横にはみ出さない
 */

const EXPECTED_HEADS = ["出どころ", "取り込み", "集計の期間", "分析の限界"];

test.describe("トップのデータの出どころの表", () => {
  test.describe.configure({ timeout: 120000 });

  for (const { width, height } of [
    { width: 375, height: 812 },
    { width: 1440, height: 900 },
  ]) {
    test(`${width}px ja: 見出し・4行・置き場・断り`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      const box = page.locator(".home-ai-intro .home-ai-intro__source");
      await expect(box).toBeVisible({ timeout: 30000 });
      await expect(box.locator("h3")).toHaveText(
        "データの出どころ・集計の期間・分析の限界",
      );

      const heads = await box
        .locator("dl dt")
        .evaluateAll((dts) => dts.map((dt) => dt.textContent));
      expect(heads).toEqual(EXPECTED_HEADS);
      for (const dd of await box.locator("dl dd").all()) {
        await expect(dd).not.toHaveText("");
      }
      await expect(box.locator("dl dd").nth(0)).toContainText(
        "ボートレース公式サイト",
      );
      await expect(box.locator("dl dd").nth(3)).toContainText(
        "結果を保証するものではありません",
      );

      // よくある質問の後（節の最後）
      const neighbors = await box.evaluate((el) => ({
        prev: el.previousElementSibling?.className ?? null,
        next: el.nextElementSibling?.className ?? null,
      }));
      expect(neighbors).toEqual({
        prev: "home-ai-intro__faq",
        next: "home-ai-intro__operator",
      });

      for (const word of ["的中", "回収", "買い目", "本命", "競艇"]) {
        await expect(box).not.toContainText(word);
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
    await expect(page.locator(".home-ai-intro__source")).toHaveCount(0);
  });
});
