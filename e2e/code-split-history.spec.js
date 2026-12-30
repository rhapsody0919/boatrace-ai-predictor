// 塊を待つ間の履歴と、失敗の画面から移った先の位置
import { test, expect } from "./fixtures.js";

const CHUNK = /\/pages\/WinningTechniqueAnalysis\.jsx|\/assets\/WinningTechniqueAnalysis-[^/]*\.js/;

test("待つ間に同じリンクを続けて押しても、「戻る」は1回で前の画面に戻る", async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(CHUNK, async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/about");
  await page.goto("/today");
  const link = page.getByRole("link", { name: "📊 データ分析ツール" });
  await link.click();
  await expect(page.locator("html[data-chunk-loading]")).toHaveCount(1);
  await link.click();
  await link.click();
  release();
  await expect(page.locator(".winning-technique-container")).toBeVisible({ timeout: 30000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);
});

test("失敗の画面からヘッダで移った先は、頭から始まる", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 500 });
  await page.route(CHUNK, (route) => route.abort());
  await page.goto("/winning-technique");
  await expect(page.locator(".data-fetch-error")).toBeVisible();
  // 失敗の画面は短いので、下を足して送れる状態にする
  await page.addStyleTag({ content: "body { min-height: 3000px; }" });
  await page.evaluate(() => window.scrollTo(0, 100));
  await page.locator(".menu-btn").click();
  await page.locator('.submenu a[href="/today"]').click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.locator(".data-fetch-error")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});
