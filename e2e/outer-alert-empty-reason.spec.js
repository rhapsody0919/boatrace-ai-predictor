import { test, expect } from "./fixtures.js";
import { BEFORE, BEFORE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * 欠場・中止でアラートが全部外れた日に、「朝に出ます」「基準を超えた艇がいませんでした」と言わず、外した件数を出す
 */

test.describe.configure({ timeout: 120_000 });

const today = (page) => page.getByTestId("outer-alert-today");

/** JST の朝7時（予想がそろう時刻の前） */
const at7 = (page) => page.clock.setFixedTime(new Date(Date.parse(`${BEFORE}T07:00:00+09:00`)));

test("/today: 全部が中止の日は、中止のレースのアラートの件数を出す", async ({ page }) => {
  await serve(page, { date: BEFORE, live: false, exhibition: false });
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: BEFORE_ID, venue_code: 9, race_number: 5, start_time: "23:50:00", cancellation_status: "confirmed" }] }),
  );
  await page.goto("/today");
  await expect(today(page)).toContainText("中止で外したアラート 1件", { timeout: 30000 });
  await expect(today(page).locator(".outer-alert__count b")).toHaveText("アラート 0件");
  await expect(today(page)).not.toContainText("基準を超えた艇がいませんでした");
});

test("/today とトップ: 一部だけ中止の日も、中止で外した件数を出す", async ({ page }) => {
  await serve(page, { date: BEFORE, live: false, exhibition: false });
  const other = `${BEFORE}-09-06`;
  const row = (race_id, race_number, cancellation_status) => ({ race_id, venue_code: 9, race_number, start_time: "23:50:00", cancellation_status });
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: [BEFORE_ID, other].map((race_id) => ({ race_id, alert5_band: null, alert6_band: 1 })) }),
  );
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: [row(BEFORE_ID, 5, null), row(other, 6, "confirmed")] }));
  for (const path of ["/today", "/"]) {
    await page.goto(path);
    await expect(today(page)).toContainText("中止で外したアラート 1件", { timeout: 30000 });
    await expect(today(page).locator(".outer-alert__count b")).toHaveText("アラート 1件");
  }
});

test("/today: 欠場で全部外れた日は、朝の時刻でも「朝に出ます」と言わない", async ({ page }) => {
  await serve(page, { date: BEFORE, live: false, absentBoat: 6 });
  await at7(page);
  await page.goto("/today");
  await expect(today(page)).toContainText("欠場で外したアラート 1件（津5R 6号艇）", { timeout: 30000 });
  await expect(today(page)).not.toContainText("朝（8時ごろ）");
  await expect(page.getByTestId("ai-picks-empty")).toHaveText("今日の AI予想のレースは、すべて中止か、欠場の艇がいるレースです。");
});

test("AI予想ページ: 欠場で全部外れた日は、朝の時刻でも0件と外した艇を出す", async ({ page }) => {
  await serve(page, { date: BEFORE, live: false, absentBoat: 6 });
  await at7(page);
  await page.goto("/ai-prediction");
  const card = page.getByTestId("ai-pred-today");
  await expect(card).toContainText("欠場で外したアラート 1件（津5R 6号艇）", { timeout: 30000 });
  await expect(card).toContainText("アラート 0件");
  await expect(card).not.toContainText("朝（8時ごろ）");
});
