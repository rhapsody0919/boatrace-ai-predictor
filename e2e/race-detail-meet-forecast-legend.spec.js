// 今節タブの得点率早見の注（オーナー承認 2026-12-09、plan.md §14）: 表の下は色の凡例の1行だけにし、色の決まりと青い数字の意味は「目安と必要得点の出し方」の畳みの中へ移す（消さない）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

test("早見の表の下は色の凡例の1行で、色の決まりと青い数字の意味は畳みの中にある", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "今節" }).first().click();
  const card = page.locator(".rmt-card", { has: page.locator(".rmt-forecast-table") });
  await expect(card.locator(".rmt-forecast-table")).toBeVisible({ timeout: 30000 });
  const side = card.locator(".race-split__side");
  // 畳みの外に出る段落は凡例の1行だけ
  await expect(side.locator(":scope > p")).toHaveText([
    "色＝その着なら準優の目安6.00以上／青＝今すでに目安以上",
  ]);
  const how = side.locator("details.rmt-how");
  await expect(how).not.toHaveAttribute("open", /.*/);
  await how.locator("summary").click();
  await expect(how).toContainText("色が付いたセルは、今日その着順を取れば");
  await expect(how).toContainText("得点率の列の青い数字は");
  await expect(how).toContainText("目安は予選終了時点の18位の得点率です");
});
