// 直前情報の展示の表の行（一周・まわり足・直線・チルト・調整重量・当日体重・部品交換）の「?」は、頭に用語の意味の段を出す
// （indicator-parts/plan.md §14、inventory/hints-2.md。公式の定義は boatrace.jp の用語辞典。周回展示は会場が公開する値）
import { test, expect } from "./fixtures.js";

// オリジナル展示（一周・まわり足・直線）がそろう録画のレース（race-before-info-position-dots.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";
const ROWS = [
  ["一周", "一周とは", "展示航走（本番前の試走）の1周のタイム"],
  ["まわり足", "まわり足とは", "ターンの区間のタイム"],
  ["直線", "直線とは", "直線の区間のタイム"],
  ["チルト", "チルトとは", "ボートにモーターを取り付ける角度"],
  ["調整重量", "調整重量とは", "最低体重（男52kg・女47kg）に足りない分"],
  ["当日体重", "当日体重とは", "レースごとに量った選手の体重"],
  ["部品交換", "部品交換とは", "モーターの部品やプロペラを替えたこと"],
];

for (const width of [375, 1440]) {
  test(`直前情報の行の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
    const table = page.locator(".drt-table").first();
    await expect(table.locator("tbody tr").first()).toBeVisible({ timeout: 30000 });
    for (const [label, heading, text] of ROWS) {
      const button = table
        .locator("tbody tr")
        .locator(".drt-label-cell")
        .filter({ hasText: new RegExp(`^${label}`) })
        .first()
        .locator(".term-hint__button");
      await button.click();
      const first = page.locator(".term-hint__popover > .term-hint__stage").first();
      await expect(first.locator(".term-hint__heading"), label).toHaveText(heading);
      await expect(first, label).toContainText(text);
      await button.click();
      await expect(page.locator(".term-hint__popover")).toHaveCount(0);
    }
  });
}
