import { test, expect } from "./fixtures.js";

// 基本情報の比べる相手と母数・期間（plan.md §14）:
// - 事故率の目印の凡例の「?」に、意味・今期の日付（集計期間）・母数（今期30走以上だけ）
const RACE = "/race/2026-10-09-20-09";

async function openBasicInfo(page) {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, { timeout: 30000 });
}

test("事故率の目印の「?」に、出走30走以上だけに付けることと今期の集計期間が出る", async ({ page }) => {
  await openBasicInfo(page);
  const legend = page.getByTestId("rbit-accident-legend");
  await expect(legend).toBeVisible({ timeout: 25000 });
  await legend.locator(".term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover.locator(".term-hint__meaning")).toContainText("事故率とは");
  await expect(popover).toContainText("今期30走以上の選手にだけ");
  await expect(popover).toContainText("予選の得点とは別");
  await expect(popover).toContainText(/集計期間.*\d{4}-\d{2}-\d{2}〜/);
});
