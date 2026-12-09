// 直前情報の金（M 規則2、オーナー 2026-12-09、docs/design/gold-best-of-six/in-db-result.md）: 今節の前走の金は今節一周だけで、今節まわり足・今節直線は値だけ。
// 半周ラップ（このレースの値）は測る会場が少なく効き目を確かめるだけの数が無いので、値があっても金を付けない（一周・まわり足は今のまま）
import { test, expect, fetchRecorded } from "./fixtures.js";

// オリジナル展示（一周・まわり足・直線）と今節の前走がそろう録画のレース（race-before-info-unverified-no-best.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";

const rowOf = (table, label) =>
  table
    .locator("tbody tr")
    .filter({ has: table.page().locator(".drt-label-cell", { hasText: new RegExp(`^${label}`) }) })
    .first();

async function openTable(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const table = page.locator(".drt-table").first();
  await expect(rowOf(table, "今節直線").locator(".drt-sub").first()).toBeVisible({ timeout: 30000 });
  return table;
}

test("今節の前走: 金は今節一周だけ、今節まわり足・今節直線は値だけ", async ({ page }) => {
  const table = await openTable(page);
  await expect(rowOf(table, "今節一周").locator(".drt-sub.ind-best")).toHaveCount(1);
  for (const label of ["今節まわり足", "今節直線"]) {
    await expect(rowOf(table, label).locator(".drt-sub").first(), label).toContainText("前走");
    await expect(rowOf(table, label).locator(".ind-best"), label).toHaveCount(0);
  }
});

test("半周ラップ: 値があっても金を付けず、一周・まわり足の金は今のまま", async ({ page }) => {
  // 録画のレースの会場は半周ラップを測らないので、項目名と6艇の値を足す（5号艇が一番速い）
  const half = [11.2, 11.1, 11.4, 11.3, 10.9, 11.5];
  await page.route("**/rest/v1/race_original_exhibition?*", async (route) => {
    const res = await fetchRecorded(route);
    const body = await res.json();
    const row = Array.isArray(body) ? body[0] : body;
    if (row?.item_labels) row.item_labels = `${row.item_labels}|半周ラップ`;
    await route.fulfill(res.fulfillOptions({ json: body }));
  });
  await page.route("**/rest/v1/race_original_exhibition_values?*", async (route) => {
    const url = route.request().url();
    const res = await fetchRecorded(route);
    const body = await res.json();
    if (url.includes("2026-09-29-16-12") && Array.isArray(body)) {
      half.forEach((value, i) => body.push({ boat_number: i + 1, kind: "半周ラップ", value }));
    }
    await route.fulfill(res.fulfillOptions({ json: body }));
  });
  const table = await openTable(page);
  const halfRow = rowOf(table, "半周ラップ");
  await expect(halfRow.locator("td.drt-cell .drt-value").nth(4)).toHaveText("10.90");
  await expect(halfRow.locator("td.drt-best")).toHaveCount(0);
  await expect(rowOf(table, "一周").locator("td.drt-best")).toHaveCount(1);
  await expect(rowOf(table, "まわり足").locator("td.drt-best")).toHaveCount(1);
});
