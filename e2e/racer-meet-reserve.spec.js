import { test, expect, e2eTodayJST } from "./fixtures.js";

/**
 * 選手ページの「今節」の段: 最新の出走が今日の選手は、今日の走の読みを待たずに段の高さを取る。今日でない選手は空きを作らない。
 * 今日の走の読み（race_id=like.）を止めたまま、段の有無を見る
 */

test.use({ viewport: { width: 375, height: 812 } });

const dayBefore = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

for (const [name, date, count] of [
  ["最新の出走が今日なら、走の読みが届く前から段がある", () => e2eTodayJST(), 1],
  ["最新の出走が前の日なら、段を置かない", () => dayBefore(e2eTodayJST()), 0],
]) {
  test(name, async ({ page }) => {
    // 今日の走の読みは返さない
    await page.route(/\/rest\/v1\/race_entries\?.*race_id=like\./, () => {});
    // 最新の出走の1行（ページの基本の取得）
    await page.route(/\/rest\/v1\/race_entries\?select=grade(%2C|,)race_id/, (route) =>
      route.fulfill({ json: [{ grade: "A1", race_id: `${date()}-12-01`, win_rate: 7.5, local_win_rate: 7.1, global_2rate: 55, f_count: 0, motor_number: 14 }] }),
    );
    await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("racer-summary")).toBeVisible();
    await expect(page.locator('section[aria-label="今節"]')).toHaveCount(count);
    if (count) await expect(page.locator('section[aria-label="今節"]')).toContainText("今節の順位と着順を読み込み中…");
  });
}

test("着順の取り直しが0件で成功し、順位も無いときは、短い段にその事を出す", async ({ page }) => {
  const next = `${e2eTodayJST()}-12-09`;
  let historyFails = true;
  await page.route("**/rest/v1/**", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (/\/racer_profiles\?|\/racer_period_stats\?/.test(url)) return route.fallback();
    if (/\/race_entries\?.*race_id=like\./.test(url)) return route.fulfill({ json: [{ race_id: next, boat_number: 4 }] });
    // 走の履歴（着順の材料）は押すまで失敗し、取り直しは0件。ほかの読みも0件（節の得点は空）
    if (historyFails && /\/race_entries\?select=race_id,boat_number&racer_id=eq\./.test(url)) {
      return route.fulfill({ status: 500, json: { message: "stub" } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  const retry = meet.getByTestId("racer-meet-finishes").getByRole("button", { name: "再読み込み" });
  await expect(retry).toBeVisible();
  historyFails = false;
  await retry.click();
  await expect(meet).toContainText("結果の出た走はまだありません");
  await expect(meet).toHaveCSS("min-height", "0px");
});

test("順位の対象に無い選手は、着順だけの短い段に「順位の対象外」を添える", async ({ page }) => {
  // 節の得点の読み（出走表の窓）を0件にして、着順は録画のまま
  await page.route(/\/rest\/v1\/race_entries\?select=race_id(%2C|,)boat_number(%2C|,)racer_id/, (route) => route.fulfill({ json: [] }));
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
  await expect(meet).toContainText("順位の対象外");
  await expect(meet).toHaveCSS("min-height", "0px");
});

test("節の初日で今日の走の結果がまだ無いときは、順位を取りに行かず短い段を出す", async ({ page }) => {
  const next = `${e2eTodayJST()}-12-09`;
  let standingReads = 0;
  page.on("request", (req) => {
    if (req.url().includes("/rest/v1/motor_pretest_stats")) standingReads += 1;
  });
  await page.route(/\/rest\/v1\/race_entries\?.*race_id=like\./, (route) => route.fulfill({ json: [{ race_id: next, boat_number: 4 }] }));
  await page.route(/\/rest\/v1\/(races|race_results|race_conditions)\?/, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!url.includes(`in.(${next})`)) return route.fallback();
    return route.fulfill({ json: url.includes("/race_conditions?") ? [{ race_id: next, series_day: 1 }] : [] });
  });

  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("結果の出た走はまだありません");
  await expect(meet).toHaveCSS("min-height", "0px");
  await expect(page.getByTestId("racer-summary")).toBeVisible();
  expect(standingReads).toBe(0);
});
