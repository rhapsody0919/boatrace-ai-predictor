import { test, expect } from "./fixtures.js";
import { serve } from "./outer-alert-live-mock.js";

/**
 * 欠場は結果の前に直前情報で分かる。/today は欠場の艇の朝のアラートを外し、どのレースの何号艇かを添えて件数で断る。
 * 欠場の読みだけが失敗した時は、一覧を消さない
 */

test.describe.configure({ timeout: 120_000 });

const today = (page) => page.getByTestId("outer-alert-today");

test("/today: 欠場の艇のアラートは締切前でも外し、0件と、外した場・R・艇を出す", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  await page.goto("/today");
  await expect(today(page)).toContainText("欠場で外したアラート 1件（津5R 6号艇）", { timeout: 30000 });
  await expect(today(page).locator(".outer-alert__count b")).toHaveText("アラート 0件");
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(0);
  await expect(today(page)).not.toContainText("今日はアラートのレースがありません");
});

test("/today: ほかの艇の欠場では外さない", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 2 });
  await page.goto("/today");
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  await expect(today(page)).not.toContainText("欠場で外した");
});

test("/today: 欠場の情報の取得に失敗しても一覧は残し、失敗と出す", async ({ page }) => {
  await serve(page, { live: false });
  await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto("/today");
  await expect(today(page)).toContainText("欠場の情報を読み込めませんでした", { timeout: 30000 });
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(1);
});
