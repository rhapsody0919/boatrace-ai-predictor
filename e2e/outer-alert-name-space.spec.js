import { test, expect } from "./fixtures.js";

/**
 * /today の「外枠が絡みやすいレース」の行の選手名で、race_entries.player_name の姓と名の間の全角空白2つ等を1つの全角空白にそろえる
 * （本番の値は姓と名の間に全角空白が2つ入る形。normalizeRacerName、src/utils/digestMetrics.js）。
 * 表の行は日で変わるので REST を差し替える。時計は JST 12:00 に固定。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const RACE_ID = `${DATE}-03-05`;
const SP = String.fromCharCode(0x3000);

test("選手名の空白を1つの全角にそろえる", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DATE}T03:00:00Z`));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: 1, alert6_band: null }] }),
  );
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, venue_code: 3, race_number: 5, start_time: "14:00:00", cancellation_status: null }] }),
  );
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, boat_number: 5, player_name: `宮本${SP}${SP}琉正`, grade: "B2" }] }),
  );
  await page.goto("/today?outer=1");
  const row = page.getByTestId("outer-alert-today").locator(".outer-alert__list li").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  // toContainText は空白をまとめて比べるので、空白の数は textContent で見る
  const name = await row.locator('[translate="no"]').last().textContent();
  expect(name).toBe(`宮本${SP}琉正`);
});
