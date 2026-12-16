// 直前情報の展示の表の「一番速い艇との差」（6艇の位置の図の代わり、オーナー 2026-12-16 案A）: 半周ラップの行は金の枠を付けずに
// 差だけを出し、同タイムの最速は全部「最速」（visual-designer 2026-12-16 の P2: 金の無い行と同タイムの最速を確かめる）
import { test, expect, fetchRecorded } from "./fixtures.js";

// オリジナル展示がそろう録画のレース（race-before-info-gold-prev-lap-only.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";
// 録画の会場は半周ラップを測らないので足す。2号艇と5号艇が同タイムで一番速い
const HALF = [11.2, 10.9, 11.4, 11.3, 10.9, 11.5];

async function addHalfLap(page) {
  await page.route("**/rest/v1/race_original_exhibition?*", async (route) => {
    const res = await fetchRecorded(route);
    const body = await res.json();
    const row = Array.isArray(body) ? body[0] : body;
    if (row?.item_labels) row.item_labels = `${row.item_labels}|半周ラップ`;
    await route.fulfill(res.fulfillOptions({ json: body }));
  });
  await page.route("**/rest/v1/race_original_exhibition_values?*", async (route) => {
    const res = await fetchRecorded(route);
    const body = await res.json();
    if (route.request().url().includes("2026-09-29-16-12") && Array.isArray(body)) {
      HALF.forEach((value, i) => body.push({ boat_number: i + 1, kind: "半周ラップ", value }));
    }
    await route.fulfill(res.fulfillOptions({ json: body }));
  });
}

for (const width of [375, 1440]) {
  test(`半周ラップは金なしで差だけ、同タイムの最速は全部「最速」 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await addHalfLap(page);
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
    const table = page.locator(".drt-table").first();
    const halfRow = table
      .locator("tbody tr")
      .filter({ has: page.locator(".drt-label-cell", { hasText: /^半周ラップ/ }) })
      .first();
    await expect(halfRow.locator(".rbi-gap")).toHaveText(["+0.30", "最速", "+0.50", "+0.40", "最速", "+0.60"], { timeout: 30000 });
    await expect(halfRow.locator("td.drt-best")).toHaveCount(0);
    await expect(halfRow.locator("td.drt-cell .drt-value").nth(4)).toHaveText("10.90");
    // 金の付く一周・まわり足は金のまま、金の枠のセルには「最速」の字を重ねない（枠が最速の印）
    for (const label of ["一周", "まわり足"]) {
      const row = table.locator("tbody tr").filter({ has: page.locator(".drt-label-cell", { hasText: new RegExp(`^${label}`) }) }).first();
      await expect(row.locator("td.drt-best"), label).toHaveCount(1);
      await expect(row.locator("td.drt-best .rbi-gap"), label).toHaveCount(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
