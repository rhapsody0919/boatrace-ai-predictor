// 今節タブの母数の行（オーナー承認 2026-12-09、plan.md §14）: ⚠の意味は母数の行の頭に短く置き（表に⚠があるときだけ）、当社計算の順位のときは末に「順位は当社計算。」と断る
import { test, expect } from "./fixtures.js";

async function openMeetTab(page, raceId) {
  await page.goto(`/race/${raceId}`);
  await page.locator(".race-tabs-btn", { hasText: "今節" }).first().click();
  await expect(page.locator(".rmt-compare tbody tr").first()).toBeVisible({ timeout: 30000 });
}

test("表に⚠があるときは、母数の行の頭に⚠の意味、末に当社計算の断りを出す", async ({ page }) => {
  // 津 9/23 12R（予選中、6艇とも3走未満）
  await openMeetTab(page, "2026-09-23-09-12");
  await expect(page.locator(".rmt-sub").first()).toHaveText(
    /^⚠＝3走未満。節の出場は\d+人(（[^）]+）)?。順位は当社計算。$/,
  );
});

test("表に⚠が無いときは、母数の行に⚠の意味を出さない", async ({ page }) => {
  // 津 9/28 11R（6艇とも3走以上）
  await openMeetTab(page, "2026-09-28-09-11");
  await expect(page.locator(".rmt-compare .rmt-warn")).toHaveCount(0);
  await expect(page.locator(".rmt-sub").first()).toHaveText(
    /^節の出場は47人（順位の対象は42人。下に名前を出した5人を除く）。順位は当社計算。$/,
  );
});
