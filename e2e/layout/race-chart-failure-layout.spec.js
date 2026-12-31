// 展示タイムの図が読めないときも図の枠の高さを保ち、下の段を上げない
import { test, expect } from "../fixtures.js";

const cardHeight = async (page, ready) => {
  await page.goto("/race/2026-09-29-16-12");
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const card = page.locator(".race-before-info-tab .rbi-chart-card");
  await expect(card.locator(ready)).toBeVisible({ timeout: 30000 });
  return (await card.boundingBox()).height;
};

test("375px: 図の失敗の枠は、図と同じ高さを保つ", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "layout-mobile", "幅は試験の中で固定する");
  await page.setViewportSize({ width: 375, height: 700 });
  const drawn = await cardHeight(page, ".recharts-surface");
  await page.route(/\/ExhibitionBarChart[-.][^/]*$/, (route) => route.fulfill({ status: 404, body: "" }));
  const failed = await cardHeight(page, ".inline-fetch-error");
  expect(Math.abs(failed - drawn), `図 ${drawn}px・失敗 ${failed}px`).toBeLessThanOrEqual(8);
});
