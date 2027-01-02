import { test, expect } from "./fixtures.js";

// レースの画面から分析へのリンクを押すと、分析の塊が届くまでレースの画面が残る。その間のタブの書き戻し
// （?tab=）が URL をレースに戻し、移動が取り消されていた（遅い回線と dev の起動直後に起きた）
test("行き先の塊を待つ間にレースの画面が URL を書いても、移動は取り消されない", async ({ page }) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let requested = false;
  await page.route(/\/WinningTechniqueAnalysis[^/]*\.jsx?(\?.*)?$/, async (route) => {
    requested = true;
    await held;
    await route.fallback();
  });
  await page.goto("/race/2026-12-05-02-01");
  await expect(page.locator(".race-tabs-btn").first()).toBeVisible({ timeout: 30000 });
  // 別のレースのページへのリンクと同じ経路（React Router）で、分析へ移る
  await page.locator('a[href="/winning-technique"]').first().click();
  await expect.poll(() => requested).toBe(true);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).click();
  await expect(page.locator(".race-tabs-btn.is-active")).toContainText("基本情報");
  expect(new URL(page.url()).pathname).toBe("/winning-technique");
  release();
  await expect(page.locator(".analysis-tab-btn").first()).toBeVisible({ timeout: 30000 });
  expect(new URL(page.url()).pathname).toBe("/winning-technique");
});
