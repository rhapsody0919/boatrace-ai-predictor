import { test, expect } from "./fixtures.js";

// 基本情報の比べる相手と母数・期間（plan.md §14）:
// - 直近10走の線の吹き出しに、その走の6艇の中の ST の順位
const RACE = "/race/2026-10-09-20-09";

async function openBasicInfo(page) {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, { timeout: 30000 });
}

test("直近10走の線の吹き出しに、その走の6艇の中の ST の順位が出る", async ({ page }) => {
  await openBasicInfo(page);
  await page.locator(".rbit-bar-row").nth(2).click();
  const trend = page.locator(".rbit-expanded .rbit-recent-trend");
  await expect(trend.locator(".trc-svg")).toBeVisible({ timeout: 30000 });
  // 押す前から出ている最新の走（10/09 2R、ST .07 は6艇中2番目。下の表の「.07(2)」と同じ）
  const tip = page.locator(".rbit-expanded .trc-tip-latest");
  await expect(tip).toContainText("6着 ST .07 （6艇中2番目に早い）");
  await expect(page.locator(".rbit-expanded .rbit-trend table")).toContainText(".07(2)");
});
