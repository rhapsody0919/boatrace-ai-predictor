import { test, expect } from "./fixtures.js";

/**
 * 選手ページの見出しの F・L の札（札の束 第6段）。最新の出走が今日と同じ期の中のときだけ、級の右に F・L を出す。
 * 録画の日は 2026-12-05（期は 11/1〜4/30）。期をまたいだ最新の出走（前の期の本数）では出さない。
 */
test.describe.configure({ timeout: 180_000 });
const WAIT = 60_000;
const LATEST = (url) => url.pathname.endsWith("/race_entries") && url.search.includes("l_count") && url.search.includes("limit=40");
const TIMINGS = (url) => url.pathname.endsWith("/race_start_timings") && url.search.includes("is_flying") && !url.search.includes("start_timing");

async function open(page, row, width, flying = false) {
  await page.route(LATEST, (route) => route.fulfill({ json: [{ boat_number: 3, ...row }] }));
  await page.route(TIMINGS, (route) => route.fulfill({ json: flying ? [{ race_id: row.race_id, boat_number: 3, is_flying: true }] : [] }));
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/racer/4320");
  await expect(page.locator(".racer-profile-loading")).toHaveCount(0, { timeout: WAIT });
}

for (const width of [375, 1440]) {
  test(`${width}px: 今期の F・L が見出しの級の右に出る（最新の出走表のレース自身の F は足す）`, async ({ page }) => {
    await open(page, { race_id: "2026-12-04-02-11", f_count: 1, l_count: 1 }, width, true);
    const chips = page.locator(".racer-profile-header [data-kind=flying], .racer-profile-header [data-kind=late]");
    await expect(chips).toHaveText(["F2", "L1"], { timeout: WAIT });
    await page.locator(".racer-profile-header .term-hint__button").first().click();
    await expect(page.locator(".term-hint__popover")).toContainText("今期");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("最新の出走が前の期なら F・L を出さない", async ({ page }) => {
  await open(page, { race_id: "2026-10-20-02-11", f_count: 1, l_count: 1 }, 375);
  await expect(page.locator(".racer-profile-header")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".racer-profile-header [data-testid=racer-labels]")).toHaveCount(0);
});
