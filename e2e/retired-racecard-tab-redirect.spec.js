import { test, expect } from "./fixtures.js";

/**
 * 外した出走表データのタブの古い URL（?tab=racecard）は、同じ組（レース）の先頭の超展開データへ移る
 * （オーナー 2026-12-16「?tab=racecard の出走表は不要」）。
 */
test("?tab=racecard は超展開データのタブへ移り、会場・レースの指定を引き継ぐ", async ({
  page,
}) => {
  await page.goto("/winning-technique?tab=racecard&venue_code=16&race_id=2026-09-30-16-07");
  await expect(page).toHaveURL(/tab=attackdefense/);
  await expect(page).toHaveURL(/venue_code=16/);
  await expect(page.locator("#attack-defense-venue-select")).toBeVisible({ timeout: 30000 });
});

test("分析ツールのタブに「出走表データ」は無い", async ({ page }) => {
  await page.goto("/winning-technique?tab=attackdefense");
  await expect(page.locator("#attack-defense-venue-select")).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("tab", { name: /出走表データ/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /出走表データ/ })).toHaveCount(0);
});
