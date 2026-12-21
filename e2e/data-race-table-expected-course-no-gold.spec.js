// M 規則2（オーナー 2026-12-07）: データ出走表の「想定コース1着率」には金枠を付けない。
// 違うコースの率を横に並べて1位を取るので、金の94〜96%が1号艇で「1号艇」の言い換えになる（docs/design/gold-best-of-six/result.md）。
// 率・1着数/進入数・全国の同じコースとの差は残す。ほかの行（全国勝率）の金は今のまま
import { test, expect } from "./fixtures.js";

test("データ出走表の想定コース1着率に金枠を付けず、値と全国との差は残す", async ({ page }) => {
  await page.goto("/race/2026-09-27-02-11");
  await page.locator('.race-tabs-btn:has-text("基本情報")').first().click();
  const table = page.locator("#data-race-table");
  const rowOf = (label) =>
    table.locator("tbody tr").filter({ has: page.locator(".drt-label-cell", { hasText: label }) }).first();
  const course = rowOf("想定コース1着率");
  await expect(course).toBeVisible({ timeout: 30000 });
  await expect(course.locator("td.drt-cell").first()).toContainText(/\d+%/);
  await expect(course.locator(".drt-course-diff").first()).toBeVisible();
  await expect(course.locator("td.drt-best")).toHaveCount(0);
  // 効き目を確かめた全国勝率の金は残る
  await expect(rowOf("勝率").locator("td.drt-best")).toHaveCount(1);
});
