// 朝のアラートの行は、割合の呼び名が長くても選手名を1行で出す（375px）
import { test, expect } from "../fixtures.js";

const DATE = "2026-12-10";
const RACE_ID = `${DATE}-03-05`;

test("375px: アラートの行の選手名が折れない", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DATE}T03:00:00Z`));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: 2, alert6_band: null }] }),
  );
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, venue_code: 3, race_number: 5, start_time: "14:00:00", cancellation_status: null }] }),
  );
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, boat_number: 5, player_name: "上野　真之介", grade: "A1" }] }),
  );
  await page.goto("/today?outer=1");
  const name = page.getByTestId("outer-alert-today").locator(".outer-alert__boat b").first();
  await expect(name).toBeVisible({ timeout: 30000 });
  const box = await name.evaluate((el) => ({ height: el.getBoundingClientRect().height, font: parseFloat(getComputedStyle(el).fontSize) }));
  expect(box.height).toBeLessThan(box.font * 2);
});
