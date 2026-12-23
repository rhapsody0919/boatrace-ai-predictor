// 選手ページの全期間の札は、直書きの「2025/12〜」でなく、集計した初日を値から出す（period-units spec §5 の5）。
// 初日は取得の窓（見た日の730日前）と当サイトの記録の始まり（2025-12-03）の遅い方。録画の時刻では記録の始まりが効く
import { test, expect } from "./fixtures.js";

test("選手ページの会場別・枠番別の札と「?」の頭に、集計した初日が出る", async ({ page }) => {
  test.slow();
  await page.goto("/racer/3941");
  const stats = page.locator(".racer-performance-stats");
  const venue = stats.locator(".racer-technique-profile", { has: page.locator("h3", { hasText: "会場別成績" }) });
  const boat = stats.locator(".racer-technique-profile", { has: page.locator("h3", { hasText: "枠番別成績" }) });
  await expect(venue.locator(".period-tag")).toHaveText("2025/12/3〜", { timeout: 30000 });
  await expect(boat.locator(".period-tag")).toHaveText("2025/12/3〜");
  await venue.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("2025年12月3日以降・最大過去2年");
  await page.keyboard.press("Escape");
  // 直書きの月の形は残らない（レース条件別の札は次の PR で直すので、ここでは除く）
  await expect(
    stats.locator(".racer-technique-profile:not(.racer-cond-stats) .period-tag", { hasText: /^2025\/12〜/ }),
  ).toHaveCount(0);
});
