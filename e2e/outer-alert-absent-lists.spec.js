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

test("欠場の読みに失敗した時は今日の AI予想にそう書き、札の結果は控えに残さない", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  let failing = true;
  await page.route("**/rest/v1/exhibition_data*", (route) =>
    failing ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback(),
  );
  await page.goto("/today");
  await expect(picks(page)).toContainText("欠場の情報を読み込めませんでした", { timeout: 30000 });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  await expect(page.getByTestId("outer-alert-badge-6").first()).toBeVisible({ timeout: 30000 });
  failing = false;
  await page.reload();
  await expect(page.getByTestId("oaba")).toContainText("なし（6号艇が欠場）", { timeout: 30000 });
  await expect(page.getByTestId("outer-alert-badge-6")).toHaveCount(0);
});

test("会場ページは、欠場で出さないレースの理由を画面の下の欄でも書く", async ({ page }) => {
  const date = "2026-09-28";
  const idOf = (n) => `${date}-05-0${n}`;
  const races = [1, 2, 3, 4];
  const six = [1, 2, 3, 4, 5, 6];
  await page.setViewportSize({ width: 375, height: 800 });
  await page.clock.setFixedTime(new Date(`${date}T14:00:00+09:00`));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (r) =>
    r.fulfill({ json: races.map((n) => ({ race_id: idOf(n), p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1] })) }),
  );
  await page.route("**/rest/v1/races?*", (r) =>
    r.fulfill({ json: races.map((n) => ({ race_id: idOf(n), venue_code: 5, race_number: n, start_time: `1${n}:00:00`, cancellation_status: null })) }),
  );
  await page.route("**/rest/v1/exhibition_data*", (r) => r.fulfill({ json: [{ race_id: idOf(3), boat_number: 2, is_absent: true }] }));
  await page.route("**/api/predictions/**", (r) =>
    r.fulfill({
      json: {
        generatedAt: `${date}T00:00:00Z`,
        updatedAt: `${date}T00:00:00Z`,
        races: races.map((n) => ({ raceId: idOf(n), venueCode: 5, raceNumber: n, startTime: `1${n}:00`, entries: six.map((i) => ({ number: i, name: `選手${i}`, grade: "B1" })), predictions: {}, exhibitionData: [], result: null })),
      },
    }),
  );
  await page.goto("/venue/5");
  const cards = page.locator(".race-grid > .race-card");
  await expect(cards.nth(2).getByTestId("venue-race-picks-none")).toContainText("欠場の艇がいるため、AI の1着の見込みは出していません。", { timeout: 30000 });
  await expect(cards.nth(3).getByTestId("venue-race-picks")).toBeVisible();
});
