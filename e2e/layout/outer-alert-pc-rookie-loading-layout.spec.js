// PC（1200px 以上）のトップと /today で、「今日走る新人」の読み込みの間も2列の右を空けない（#4883 の CI で、外枠だけ着いて新人が
// まだの時に all-pages-layout の「グリッドに使われていない幅が無い」が「空トラック」で落ちた。2026-12-14）。新人の返事を止めて再現する
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { inspectGrids, expectNoWastedGrids } from "./helpers.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const RACE_ID = `${DATE}-03-05`;

async function serve(page) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: 2, alert6_band: null }] }),
  );
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, venue_code: 3, race_number: 5, start_time: "12:14:00", cancellation_status: null }] }),
  );
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, boat_number: 5, player_name: "選手5", grade: "A1" }] }),
  );
  // 新人の返事は試験の間は返さない（読み込みの間を保つ）
  await page.route("**/rest/v1/rookie_daily?*", () => new Promise(() => {}));
}

for (const url of ["/", "/today"]) {
  test(`${url}: 新人の読み込みの間も、外枠の節の2列の右が空かない`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1200, viewportSkipReason("PC（1200px 以上）の2列を見る"));
    await serve(page);
    await page.goto(url);
    await expect(page.getByTestId("outer-alert-today")).toBeVisible({ timeout: 30000 });
    const grids = await inspectGrids(page);
    expectNoWastedGrids({ ...grids, found: grids.found.filter((g) => g.cls.startsWith("outer-alert")) });
  });
}
