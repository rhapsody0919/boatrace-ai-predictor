// 展示後の予想は、公開の開始日（2027-01-03）より前のレースには出さない。内部確認（?outer_live=1）の端末だけは、開始日より前の開催中のレースも見られる
import { test, expect } from "./fixtures.js";
import { serve } from "./outer-alert-live-mock.js";

test.describe.configure({ timeout: 120_000 });

const card = (page) => page.getByTestId("oalv");

test("開始日の前の日は、内部確認でなければレース詳細にも /today にも出さず、outer_alert_live を読まない", async ({ page }) => {
  const asked = await serve(page, { date: "2027-01-02" });
  await page.goto("/race/2027-01-02-09-05?tab=aiPrediction");
  await expect(page.getByTestId("oapc-finish")).toBeVisible({ timeout: 40000 });
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId("value-tag")).toHaveCount(0);
  await page.goto("/today");
  await expect(page.getByTestId("outer-alert-today")).toContainText("アラート 1件", { timeout: 30000 });
  await expect(page.getByTestId("value-tag")).toHaveCount(0);
  await expect(page.getByTestId("outer-alert-marks")).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("開始日の前の日でも、内部確認なら展示の前後が見られる", async ({ page }) => {
  await serve(page, { date: "2027-01-02" });
  await page.goto("/race/2027-01-02-09-05?tab=aiPrediction&outer_live=1");
  await expect(card(page)).toContainText("展示後の予想", { timeout: 40000 });
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
  await expect(page.getByTestId("oalv-forecast")).toContainText("展示後");
});

test("開始日のレースは、内部確認でなくても出る", async ({ page }) => {
  await serve(page, { date: "2027-01-03" });
  await page.goto("/race/2027-01-03-09-05?tab=aiPrediction");
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 40000 });
  await expect(page.getByTestId("oalv-forecast")).toContainText("展示後");
});
