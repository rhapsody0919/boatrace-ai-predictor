import { test, expect } from "./fixtures.js";

/**
 * 会場ページ（本日）で、出走表の下の部品が使う読み（outer_alert_predictions・race_conditions）が、空でない中身で
 * 遅れて届いても、着地した会場カードはヘッダーのすぐ下に保たれる。
 * venue-next-race.spec.js:243 が #5353 の CI で「ヘッダーより689px 上」になったのは、固定の日（2026-09-28）が録画に無く
 * 本番へ素通しして、実データが遅れて届いたとき。ここでは同じ形を、中身のある応答を遅らせて返して作る。
 */

const DATE = "2026-09-28";
const VENUE = 5;
const raceIds = Array.from({ length: 12 }, (_, i) => `${DATE}-05-${String(i + 1).padStart(2, "0")}`);
const startOf = (n) => {
  const m = 10 * 60 + 30 + (n - 1) * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const minutesOf = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const edgeData = (at) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: raceIds.map((raceId, i) => ({
    raceId,
    venueCode: VENUE,
    venue: "多摩川",
    raceNumber: i + 1,
    startTime: startOf(i + 1),
    entries: [1, 2, 3, 4, 5, 6].map((n) => ({
      number: n, name: `テスト選手${n}`, grade: "B1", age: 30, winRate: 5.0, localWinRate: 5.0,
      motorNumber: n, motor2Rate: 35, boatNumber: n, boat2Rate: 35,
    })),
    predictions: {},
    exhibitionData: [],
    result: minutesOf(startOf(i + 1)) <= minutesOf(at) - 40 ? { rank1: 1, rank2: 2, rank3: 3 } : null,
  })),
});

test.describe("出走表の下の部品の読みが、中身つきで遅れて届いても着地が外れない", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  for (const delayMs of [350, 1100]) {
    test(`${delayMs}ms 遅れて届いても、会場カードはヘッダーのすぐ下に保たれる（空でない応答。strict の固定の応答だけ）`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(`${DATE}T14:00:00+09:00`));
      await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData("14:00") }));
      const late = (json) => async (route) => {
        await new Promise((r) => setTimeout(r, delayMs));
        await route.fulfill({ json });
      };
      await page.route(/\/rest\/v1\/outer_alert_predictions(\?|$)/, late(raceIds.map((race_id) => ({ race_id, p_win: 0.31, alert5_band: "B", alert6_band: "B" }))));
      await page.route(/\/rest\/v1\/race_conditions(\?|$)/, late(raceIds.map((race_id) => ({ race_id, wind_direction: 4, wind_speed: 3, wave_height: 5, weather_observed_at: `${DATE}T04:30:00Z` }))));
      await page.goto(`/venue/${VENUE}`);
      await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
      // データの入った会場カードに替わる（要約が出る）のを待ってから、位置が保たれているか見る
      await expect(page.getByTestId("venue-day-summary-teaser")).toContainText("確定", { timeout: 15000 });
      const headerBottom = await page.locator(".app-header").evaluate((e) => e.getBoundingClientRect().bottom);
      const holder = page.getByTestId("venue-next-race-cards");
      await expect.poll(() => holder.evaluate((e) => e.getBoundingClientRect().top), { timeout: 5000 }).toBeGreaterThanOrEqual(headerBottom - 1);
      await expect.poll(() => holder.evaluate((e) => e.getBoundingClientRect().top), { timeout: 5000 }).toBeLessThan(headerBottom + 40);
    });
  }
});
