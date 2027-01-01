import { test, expect } from "./fixtures.js";
import { BEFORE, BEFORE_ID, RACE_ID, serve } from "./outer-alert-live-mock.js";

/** 見出しの小さい札は、展示後の値を出す旗が入った時だけ「朝の」アラートと書く */

test.describe.configure({ timeout: 120_000 });

test("開始日より前のレースは小さい札は今の字で、outer_alert_live を読まない", async ({ page }) => {
  const asked = await serve(page, { date: BEFORE });
  await page.goto(`/race/${BEFORE_ID}`);
  const badge = page.getByTestId("outer-alert-badge-6").first();
  await expect(badge).toHaveText("!6号艇アラート", { timeout: 30000 });
  expect(asked).toEqual([]);
});

test("旗が入ると「朝の」を付ける", async ({ page }) => {
  await serve(page);
  await page.goto(`/race/${RACE_ID}?outer_live=1`);
  await expect(page.getByTestId("outer-alert-badge-6").first()).toHaveText("!朝の6号艇アラート", { timeout: 30000 });
});

test("予想のタブの札の節の外でも、展示後の形では「朝の6号艇アラート」と書く", async ({ page }) => {
  await serve(page);
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  await expect(page.getByText("朝の6号艇アラート").first()).toBeVisible({ timeout: 30000 });
});
