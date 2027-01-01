import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * 欠場は結果の前に直前情報で分かる。欠場の艇の朝のアラートは /today とレース詳細の両方で外し、件数で断る。
 * ほかの艇の欠場では、朝のアラートを残す
 */

test.describe.configure({ timeout: 120_000 });

const today = (page) => page.getByTestId("outer-alert-today");

test("/today: 欠場の艇のアラートは締切前でも外し、件数で断る", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  await page.goto("/today");
  await expect(today(page)).toContainText("欠場で外したアラート 1件", { timeout: 30000 });
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(0);
  await expect(today(page)).not.toContainText("今日はアラートのレースがありません");
});

test("/today: ほかの艇の欠場では外さない", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 2 });
  await page.goto("/today");
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  await expect(today(page)).not.toContainText("欠場で外した");
});

test("レース詳細: 欠場の艇のアラートは出さず、計算なしの1行にする", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  await expect(page.getByTestId("oaba")).toHaveText("5・6号艇アラート 計算なし（欠場）", { timeout: 30000 });
});

test("レース詳細: ほかの艇の欠場では朝のアラートを残す", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 2 });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  await expect(page.getByTestId("oaba-6")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("oaba")).not.toContainText("欠場");
});
