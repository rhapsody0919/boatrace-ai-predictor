// 直前情報タブの「展示済」の印: 展示進入が入っていて結果がまだのとき出す。展示の前・結果の後は出さない（ご意見 12/15、オーナー 12/16 案2）。
import { test, expect } from "./fixtures.js";

const RACE = "2026-09-28-09-11";
const row = (boat, course) => ({
  boat_number: boat, exhibition_time: 6.7, tilt: -0.5, adjustment_weight: 0, propeller_change: null,
  parts_changed: null, today_weight: 52.0, prev_race_no: null, prev_entry_course: null,
  prev_start_timing: null, prev_finish_rank: null, exhibition_course: course, is_absent: false,
  updated_at: "2026-09-28T03:00:00Z",
});

const UNFIN = "2026-09-22-09-02";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i, name: `テスト選手${i}`, grade: "B1", age: 30, winRate: 5.0, localWinRate: 5.0,
  motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35,
}));
const unfinishedRace = {
  raceId: UNFIN, venueCode: 9, venue: "津", raceNumber: 2, startTime: "23:50",
  cancellationStatus: null, entries, predictions: {}, exhibitionData: [], result: null, inCaution: null,
};

// unfinished=true: 結果のまだ無いレース（Edge API と REST を差し替え。race-share-text.spec.js と同じ形）
async function open(page, rows, unfinished = false) {
  if (unfinished) {
    await page.route("**/api/predictions/**", (route) =>
      route.fulfill({ json: { generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), races: [unfinishedRace] } }),
    );
    await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  }
  await page.route("**/rest/v1/exhibition_data?*", (route) =>
    route.request().url().includes("exhibition_course")
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) })
      : route.fallback(),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/race/${unfinished ? UNFIN : RACE}`);
  await expect(page.locator('[role="tab"]:has-text("直前情報")')).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1500);
}

test("展示進入が入っていても結果が出たレースでは印を出さない", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 5, 6].map((b) => row(b, b)));
  await expect(page.locator('[data-testid="race-tab-badge-beforeInfo"]')).toHaveCount(0);
});

test("展示の前（展示進入なし）は印を出さない", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 5, 6].map((b) => row(b, null)));
  await expect(page.locator('[data-testid="race-tab-badge-beforeInfo"]')).toHaveCount(0);
});

test("結果の前で展示進入が入っていると「展示済」の印が出る", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 5, 6].map((b) => row(b, b)), true);
  await expect(page.locator('[data-testid="race-tab-badge-beforeInfo"]')).toHaveText("展示済");
});

test("結果の前でも展示の前（展示進入なし）なら印は出ない", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 5, 6].map((b) => row(b, null)), true);
  await expect(page.locator('[data-testid="race-tab-badge-beforeInfo"]')).toHaveCount(0);
});
