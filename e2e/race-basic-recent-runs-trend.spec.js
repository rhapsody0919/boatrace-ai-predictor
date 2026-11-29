import { test, expect } from "./fixtures.js";

// 基本情報の開いた艇の直近10走（R-11、オーナー 2026-11-29 承認）: 表の上に本番 ST の線と点の中の着順の図。
// F の走は値を描かず上の帯に「F」。左端の点は縦の目盛りの字にかからない。下の表はそのまま残る
const RACE = "/race/2026-09-30-06-06";

test("2号艇の行を開くと、直近10走の ST の線と着順の点・F の帯が表の上に出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, { timeout: 30000 });
  await page.locator(".rbit-bar-row").nth(1).click();
  const trend = page.locator(".rbit-expanded .rbit-recent-trend");
  await expect(trend.locator(".trc-svg")).toBeVisible({ timeout: 30000 });
  await expect(trend.locator(".trc-svg")).toHaveAttribute("aria-label", /直近10走の本番ST と着順/);
  // 線は今の艇番（2号艇）の色。値のある9走は点の中に着順、F の1走は上の帯
  await expect(trend.locator(".trc-line-2 .trc-stroke").first()).toBeAttached();
  await expect(trend.locator(".trc-mark")).toHaveCount(9);
  await expect(trend.locator(".trc-mark-text")).toHaveText(["3", "4", "1", "2", "2", "4", "1", "5", "4"]);
  await expect(trend.locator(".trc-flag-F")).toHaveCount(1);
  // 左端の点（最も古い走）が縦の目盛りの字より右にある
  const dot = await trend.locator(".trc-mark-dot").first().boundingBox();
  const ticks = trend.locator("text.trc-tick[text-anchor='end']");
  const n = await ticks.count();
  let tickRight = 0;
  for (let i = 0; i < n; i += 1) {
    const b = await ticks.nth(i).boundingBox();
    if (b) tickRight = Math.max(tickRight, b.x + b.width);
  }
  expect(n).toBeGreaterThan(0);
  expect(dot.x).toBeGreaterThan(tickRight);
  // 下の表（新しい順）は残る。最も新しい走と最も古い走の日付が表にある
  const table = page.locator(".rbit-expanded .rbit-trend table");
  await expect(table).toBeVisible();
  await expect(table).toContainText("09-22");
  await expect(table).toContainText("09-17");
});
