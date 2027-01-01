import { test, expect } from "./fixtures.js";
import { BEFORE, BEFORE_ID, RACE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * 欠場は結果の前に直前情報で分かる。レース詳細は欠場の艇のアラートを外し、下の表も「欠場」にする。
 * ほかの艇の欠場では、朝のアラートを残す
 */

test.describe.configure({ timeout: 120_000 });

const open = (page) => page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
const finish = (page) => page.getByTestId("oapc-finish");

test("レース詳細: 欠場の艇のアラートは出さず、下の表もその艇は「欠場」で札を付けない", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  await open(page);
  await expect(page.getByTestId("oaba")).toHaveText("5・6号艇アラート なし（6号艇が欠場）", { timeout: 30000 });
  await expect(finish(page).locator(".oapc-absent")).toHaveCount(1);
  await expect(finish(page).locator(".oapc-row").nth(5)).toContainText("欠場");
  await expect(finish(page).locator(".oapc-alert-tag")).toHaveCount(0);
  await expect(page.getByTestId("oapc-first-second").getByRole("button", { name: /6号艇/ })).toHaveCount(0);
  await expect(page.getByTestId("oapc-top")).not.toContainText("6-");
});

test("レース詳細: ほかの艇の欠場では朝のアラートを残す", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 2 });
  await open(page);
  await expect(page.getByTestId("oaba-6")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("oaba")).not.toContainText("欠場");
  await expect(finish(page).locator(".oapc-alert-tag")).toHaveCount(1);
});

test("レース詳細: 欠場の情報の取得に失敗したら、アラートと表は残して失敗と出す", async ({ page }) => {
  await serve(page, { date: BEFORE, live: false });
  await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto(`/race/${BEFORE_ID}?tab=aiPrediction`);
  await expect(page.getByText("欠場の情報を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("oaba-6")).toBeVisible();
});
