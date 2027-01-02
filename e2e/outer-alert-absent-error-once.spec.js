import { test, expect } from "./fixtures.js";
import { serve } from "./outer-alert-live-mock.js";

/** /today は AI予想とアラートの2つの節が欠場の情報を読む。両方が失敗しても、失敗の文は1回 */

test.describe.configure({ timeout: 120_000 });

test("/today: 欠場の情報の読みの失敗は、1回だけ出す", async ({ page }) => {
  await serve(page, { live: false });
  await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto("/today");
  await expect(page.getByTestId("outer-alert-today").locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  await expect(page.getByTestId("ai-picks").getByTestId("ai-picks-row")).toHaveCount(1, { timeout: 30000 });
  await expect(page.getByText("欠場の情報を読み込めませんでした")).toHaveCount(1);
  await expect(page.getByTestId("outer-alert-today")).toContainText("欠場の艇を外せていません");
});

test("/today: 欠場の情報が読めた時は、外せていないと書かない", async ({ page }) => {
  await serve(page, { live: false });
  await page.goto("/today");
  await expect(page.getByTestId("outer-alert-today").locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  await expect(page.getByTestId("ai-picks").getByTestId("ai-picks-row")).toHaveCount(1, { timeout: 30000 });
  await expect(page.getByText("欠場の艇を外せていません")).toHaveCount(0);
});
