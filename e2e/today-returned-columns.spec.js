import { test, expect } from "./fixtures.js";

/**
 * 昨日の帰郷選手は、10件以上の日だけ PC で段組みにする（G4 T-37。1列で約1000px に間延びしていた）。
 * 10件未満の日とスマホは1列のまま。段の数は幅で決まる（固定の列数の grid にしない）。
 * 朝のデータの表は録画に無い日付なので、行を差し替える（today-racer-links.spec.js と同じ技法）。
 */
const DATE = "2026-09-22";
const returnedRows = (n) =>
  Array.from({ length: n }, (_, i) => ({
    digest_date: DATE, section: "returned", rank: i + 1, racer_id: 4000 + i,
    racer_name: `帰郷${i + 1}`, venue_code: 1 + (i % 24),
  }));

async function openDigest(page, n) {
  await page.route("**/rest/v1/morning_digest_days*", (route) =>
    route.fulfill({
      json: { digest_date: DATE, generated_at: `${DATE}T00:00:00Z`, flying_data_complete: true, suppressed_venues: [] },
    }),
  );
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: returnedRows(n) }));
  await page.goto(`/today?date=${DATE}`);
  const section = page.locator("section.digest-section", {
    has: page.getByRole("heading", { name: "昨日の帰郷選手", exact: true }),
  });
  const list = section.locator("ul.racer-plain-list");
  await expect(list.locator("li")).toHaveCount(n, { timeout: 30000 });
  return list;
}

test("帰郷選手: 15件の日は PC で段組みになり、縦の長さが縮む", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const list = await openDigest(page, 15);
  await expect(list).toHaveClass(/racer-plain-list--columns/);
  expect(await list.evaluate((el) => getComputedStyle(el).columnWidth)).not.toBe("auto");
  // 1列なら15行で約700px。段組みなら5行ぶん程度
  const box = await list.boundingBox();
  expect(box.height).toBeLessThan(400);
});

test("帰郷選手: 7件の日は1列のまま", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const list = await openDigest(page, 7);
  await expect(list).not.toHaveClass(/racer-plain-list--columns/);
});

test("帰郷選手: スマホでは15件の日も段組みにしない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const list = await openDigest(page, 15);
  expect(await list.evaluate((el) => getComputedStyle(el).columnWidth)).toBe("auto");
});
