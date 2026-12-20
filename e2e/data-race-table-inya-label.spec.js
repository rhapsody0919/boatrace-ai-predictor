import { test, expect } from "./fixtures.js";

/**
 * データ出走表（基本情報タブ）の「級別・勝率」のセルのイン屋の札（札の束 第4段、オーナー 2026-12-19「イン屋を先に」）。
 * 級バッジ → F・L の印 → イン屋 → 新人の年目の順に並び、F・L は今までの印（今節の区別つき）のまま札の束に重ねない。
 * 録画のレース 2026-09-27-02-11 の6艇のうち 5246（132期=1年目）と 3381 を前付けの多い選手にし、5246 には F1 も付ける。
 */
test.describe.configure({ timeout: 180_000 });
const WAIT = 90_000;
const RACE = "/race/2026-09-27-02-11";
const LITE = "**/rest/v1/racer_profiles*order=racer_id*";
const ROW = (racer_id, registration_period) => ({ racer_id, name: "テスト選手", birth_date: "2000-01-01", registration_period });
const ROWS = [ROW(3381, "60期"), ROW(4466, "100期"), ROW(4734, "110期"), ROW(5096, "130期"), ROW(5246, "132期"), ROW(5410, "128期")];

async function stub(page) {
  await page.route(LITE, (route) => route.fulfill({ json: ROWS }));
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", (route) =>
    route.fulfill({ json: [3381, 5246].map((racer_id) => ({ racer_id, runs: 40, taken: 20 })) }),
  );
  await page.route("**/rest/v1/race_entries*select=boat_number%2Cwin_rate*", (route) =>
    route.fulfill({
      json: [1, 2, 3, 4, 5, 6].map((n) => ({ boat_number: n, win_rate: 5, local_win_rate: 5, global_2rate: 30, local_2rate: 30, global_3rate: 45, local_3rate: 45, f_count: n === 2 ? 1 : 0, l_count: 0 })),
    }),
  );
}

for (const width of [375, 1440]) {
  test(`${width}px: 前付けの多い艇の級のセルにイン屋が出て、新人の札の前に並ぶ`, async ({ page }) => {
    await stub(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    await expect(page.locator(".drt-table")).toBeVisible({ timeout: WAIT });
    const tags = page.locator(".drt-grade [data-kind=inya]");
    await expect(tags).toHaveCount(2, { timeout: WAIT });
    await expect(tags.first()).toHaveText("イン屋");
    // 5246（1年目）のセル: 並びは イン屋 → 新人の年目（F・L の印は2号艇の別の艇）
    const kinds = await page
      .locator(".drt-grade", { has: page.locator("[data-kind=inya]") })
      .filter({ has: page.locator(".rookie-badge--cell") })
      .first()
      .evaluate((cell) => [...cell.querySelectorAll("[data-kind=inya], .rookie-badge--cell")].map((e) => (e.dataset.kind ? "inya" : "rookie")));
    expect(kinds).toEqual(["inya", "rookie"]);
    // 札の束に F・L は入れない（印が二重にならない）
    await expect(page.locator(".drt-grade [data-kind=flying]")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
