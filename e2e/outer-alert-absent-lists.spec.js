import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * 直前情報で欠場と分かった艇は、結果の前でも「今日の AI予想」からそのレースを外し、レースの札（5・6号艇アラート）も付けない
 */

test.describe.configure({ timeout: 120_000 });

const picks = (page) => page.getByTestId("ai-picks");

// /today の一覧はレースの行を races 等から組む（mock はレース詳細用なので、足りない行をここで返す）
async function serveToday(page, absentBoat) {
  await serve(page, { live: false, absentBoat });
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, venue_code: 9, race_number: 5, start_time: "23:50:00", cancellation_status: null }] }),
  );
}

test("今日の AI予想は、欠場の艇がいるレースを出さない", async ({ page }) => {
  await serveToday(page, 2);
  await page.goto("/today");
  await expect(picks(page).getByTestId("ai-picks-empty")).toBeVisible({ timeout: 30000 });
  await expect(picks(page).getByTestId("ai-picks-row")).toHaveCount(0);
});

test("欠場の艇がいなければ、今日の AI予想に出る", async ({ page }) => {
  await serveToday(page, null);
  await page.goto("/today");
  await expect(picks(page).getByTestId("ai-picks-row")).toHaveCount(1, { timeout: 30000 });
});

test("レースの札は、欠場の艇には付けない", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  const read = page.waitForResponse((r) => r.url().includes("/exhibition_data") && r.url().includes("is_absent"), { timeout: 30000 });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  await read;
  await expect(page.getByTestId("oaba")).toContainText("なし（6号艇が欠場）", { timeout: 30000 });
  await expect(page.getByTestId("outer-alert-badge-6")).toHaveCount(0);
});

test("レースの札は、欠場でない艇には付く", async ({ page }) => {
  await serve(page, { live: false });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  await expect(page.getByTestId("outer-alert-badge-6").first()).toBeVisible({ timeout: 30000 });
});
