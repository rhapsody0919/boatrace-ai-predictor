// 枠別情報のコース別成績に、比べる相手として全選手の同じコースの1着率と母数（直近3期）の行を足す
// （plan.md §14、部品 R-31・R-32）。想定コースの表は本人の「直近3期」の直下、全コース表は表の足（tfoot。1着率のタブだけ）
import { test, expect } from "./fixtures.js";

test("想定コースの表と全コース表に、全選手（直近3期）の1着率の行が出る", async ({ page }) => {
  // 枠別情報を開いて全コース表のタブを2回替えるので、既定の60秒では手元の重い時に足りない
  test.setTimeout(120000);
  await page.setViewportSize({ width: 375, height: 812 });
  // race-detail-course-1（smoke）と同じ入り方（録画あり）
  await page.goto("/races/2026-08-11");
  await page.locator(".venue-grid-card--open").first().click();
  await page.locator(".race-card .predict-btn").first().click();
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  await expect(page.locator(".rwit-today-table")).toBeVisible({ timeout: 30000 });

  const today = page.locator(".rwit-today-table tr.rwit-today-national");
  await expect(today).toHaveCount(1, { timeout: 30000 });
  // 本人の「直近3期」の行の直下
  await expect(page.locator(".rwit-today-row-recent3 + tr")).toHaveClass("rwit-today-national");
  await expect(today.locator("th")).toHaveText("全選手の1コース（直近3期）");
  await expect(today.locator("td").first()).toHaveText(/^\d{1,3}\.\d$/);
  await expect(today.locator("td").nth(1)).toHaveText("");
  // 母数（全選手の進入数）
  await expect(today.locator("td").last()).toHaveText(/^[\d.]+万$/);

  await page.locator(".rwit-fold-summary").click();
  const grid = page.locator(".rwit-grid tfoot tr");
  await expect(grid).toHaveCount(1);
  await expect(grid.locator("th")).toHaveText("全選手（直近3期）");
  await expect(grid.locator("td")).toHaveCount(6);
  // 全選手の1コースの値は、想定コースの表の全選手の行と同じ
  await expect(grid.locator("td .rwit-grid-value").first()).toHaveText(await today.locator("td").first().innerText());
  // 2連対率・3連対率には全選手の値が無いので行を出さない（「—」は取得の失敗に読まれる）
  await page.locator(".rwit-chip", { hasText: "2連対率" }).click();
  await expect(page.locator(".rwit-grid tfoot tr")).toHaveCount(0);
  // 375px で全コース表の6列が横にあふれない（母数つきの全選手の行で広げない）
  await page.locator(".rwit-chip", { hasText: "1着率" }).click();
  const fits = await page.locator(".rwit-grid-wrapper").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
});
