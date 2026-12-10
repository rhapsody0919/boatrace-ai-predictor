import { test, expect, e2eTodayJST } from "./fixtures.js";

/**
 * 選手ページの PC（1200〜1439px）の頭の2列（今日の出走｜成績の要約）の幅の配り方を固定する。
 * - 今日の出走があるとき: 今日の出走が狭く（2:3）、要約が広い。高さはそろい、1280×800 で組の下端が最初の画面の内
 *   （字の段 #4636 で要約が伸び、半々だと下端が 800.47px になった。12/10）
 * - 今日の出走が無いとき: 要約が2列の包みの全幅
 * 取得はスタブ（録画の当日の走は日で変わる）。3941（池田浩二）
 */

const TODAY_QUERY = /\/rest\/v1\/race_entries\?.*race_id=like\./;

async function stubToday(page, entries) {
  const d = e2eTodayJST();
  const done = `${d}-12-03`;
  await page.route(TODAY_QUERY, (route) =>
    route.fulfill({ json: entries.map((e) => ({ ...e, race_id: `${d}-${e.race_id}` })) }),
  );
  const rows = {
    races: [{ race_id: done, start_time: "11:05:00" }, { race_id: `${d}-12-09`, start_time: "16:42:00" }],
    race_results: [{ race_id: done, rank1: 1, rank2: 2, rank3: 3, rank4: 4, race_status: "normal", refund_boats: [] }],
    race_conditions: [{ race_id: done, series_day: 3 }, { race_id: `${d}-12-09`, series_day: 3 }],
  };
  for (const [table, json] of Object.entries(rows)) {
    await page.route(`**/rest/v1/${table}?*`, (route) =>
      route.request().url().includes(done) ? route.fulfill({ json }) : route.fallback(),
    );
  }
}

const boxOf = (page, selector) =>
  page.locator(selector).first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, width: r.width, top: r.top, bottom: r.bottom };
  });

test.use({ viewport: { width: 1280, height: 800 } });

test("今日の出走あり: 今日の出走が狭く要約が広い（2:3）、高さがそろい、最初の画面の内", async ({ page }) => {
  await stubToday(page, [{ race_id: "12-03", boat_number: 2 }, { race_id: "12-09", boat_number: 4 }]);
  await page.goto("/racer/3941");
  await expect(page.getByTestId("racer-today-runs").locator('a[href^="/race/"]')).toHaveCount(2);
  await expect(page.getByTestId("racer-summary")).toBeVisible();

  const today = await boxOf(page, '[data-testid="racer-today-runs"]');
  const summary = await boxOf(page, '[data-testid="racer-summary"]');
  expect(summary.left).toBeGreaterThan(today.left + today.width);
  expect(today.width / summary.width).toBeCloseTo(2 / 3, 1);
  expect(Math.abs(today.top - summary.top)).toBeLessThan(2);
  expect(Math.abs(today.bottom - summary.bottom)).toBeLessThan(2);
  expect(today.bottom).toBeLessThanOrEqual(800);
});

test("要約の取得に失敗（期別成績 racer_period_stats が 500）: 今日の出走が2列の包みの全幅で、右が空かない", async ({ page }) => {
  await stubToday(page, [{ race_id: "12-03", boat_number: 2 }, { race_id: "12-09", boat_number: 4 }]);
  await page.route("**/rest/v1/racer_period_stats?*", (route) => route.fulfill({ status: 500, json: { message: "stub" } }));
  await page.goto("/racer/3941");
  await expect(page.getByTestId("racer-today-runs").locator('a[href^="/race/"]')).toHaveCount(2);
  await expect(page.locator(".racer-profile-page .inline-fetch-error").first()).toBeVisible();
  await expect(page.getByTestId("racer-summary")).toHaveCount(0);

  const wrap = await boxOf(page, ".racer-profile-top");
  const today = await boxOf(page, '[data-testid="racer-today-runs"]');
  expect(Math.abs(today.width - wrap.width)).toBeLessThan(2);
});

test("今日の出走なし: 要約が2列の包みの全幅", async ({ page }) => {
  const answered = page.waitForResponse(TODAY_QUERY);
  await stubToday(page, []);
  await page.goto("/racer/3941");
  await answered;
  await expect(page.getByTestId("racer-summary")).toBeVisible();
  await expect(page.getByTestId("racer-today-runs")).toHaveCount(0);

  const wrap = await boxOf(page, ".racer-profile-top");
  const summary = await boxOf(page, '[data-testid="racer-summary"]');
  expect(Math.abs(summary.width - wrap.width)).toBeLessThan(2);
});
