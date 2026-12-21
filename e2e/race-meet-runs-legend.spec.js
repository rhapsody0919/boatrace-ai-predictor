// 今節の日別の表の見出しの「?」に、括弧の順位と着順の色の読み方が出ること（M2、plan.md §14。読み方は「?」へ）
import { test, expect } from "./fixtures.js";

test("今節の日別の表の「?」に、展示・ST の括弧の順位と着順の色の読み方が出る", async ({ page }) => {
  test.slow();
  await page.goto("/race/2026-09-28-09-11");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  const rows = page.locator(".race-meet-tab .race-history-table tbody tr");
  await expect(rows.first()).toBeVisible({ timeout: 60000 });
  await page.locator(".rmt-runs-title .term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("かっこの数字");
  await expect(pop).toContainText("1着は金");
  // 期間の段は残る
  await expect(pop).toContainText("集計期間");
});
