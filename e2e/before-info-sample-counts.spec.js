// 直前情報の展示情報の表で、平均の値の横に母数の走数（n=）を出す（plan.md §14「母数は畳まない」、M2 直前）。
// 今節の平均（今節展示・今節一周ほか）は今節で値のある走の数、展示の前の括弧の値はその選手の過去90日の走の数（RPC の sample_count）
import { test, expect, fetchRecorded } from "./fixtures.js";

// オリジナル展示と今節の前走がそろう録画のレース（race-before-info-gold-prev-lap-only.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";

const rowOf = (page, label) =>
  page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-cell", { hasText: new RegExp(`^${label}`) }) })
    .first();

async function openTable(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  await expect(rowOf(page, "今節直線").locator(".drt-sub").first()).toBeVisible({ timeout: 30000 });
}

test("今節の平均の横に、母数の走数（n=）が出る", async ({ page }) => {
  await openTable(page);
  for (const label of ["今節展示", "今節一周", "今節まわり足", "今節直線"]) {
    const cells = rowOf(page, label).locator("td.drt-cell");
    await expect(cells, label).toHaveCount(6);
    for (let i = 0; i < 6; i += 1) {
      await expect(cells.nth(i), `${label} ${i + 1}号艇`).toContainText(/平均 \d+\.\d{2} \(n=\d+\)/);
    }
  }
});

test("展示の前の括弧の過去の平均の横に、母数の走数（n=）が出る", async ({ page }) => {
  // 録画の展示タイムを消して、展示の前の形（括弧の過去90日の平均）にする
  await page.route("**/rest/v1/rpc/get_race_exhibition_trend*", async (route) => {
    const res = await fetchRecorded(route);
    const body = await res.json();
    if (Array.isArray(body)) body.forEach((r) => (r.exhibition_time = null));
    await route.fulfill(res.fulfillOptions({ json: body }));
  });
  await openTable(page);
  const cells = rowOf(page, "展示タイム").locator("td.drt-cell");
  for (let i = 0; i < 6; i += 1) {
    await expect(cells.nth(i), `${i + 1}号艇`).toContainText(/^\(\d\.\d{2}\) \(n=\d+\)$/);
  }
});
