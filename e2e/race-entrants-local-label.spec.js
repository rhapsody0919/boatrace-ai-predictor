import { test, expect } from "./fixtures.js";

// 出走6艇の「地元」の札（札の束 第5段、オーナー 2026-12-19）。選手の所属支部が、そのレース場のある県の支部のときだけ付く。
// 録画のレース 2026-09-27-02-11（戸田＝埼玉支部）。6艇のうち 4466 を埼玉支部、3381 を福岡支部にし、地元は 4466 だけ。
// 根拠（支部）は札に書かず、見出しの「?」の中に出す
test.describe.configure({ timeout: 180_000 });
const RACE = "/race/2026-09-27-02-11";
const LITE = "**/rest/v1/racer_profiles*order=racer_id*";
const ROW = (racer_id, branch) => ({ racer_id, name: "テスト選手", birth_date: "2000-01-01", registration_period: "50期", branch });
const ROWS = [ROW(3381, "福岡"), ROW(4466, "埼玉"), ROW(4734, "東京"), ROW(5096, "福岡"), ROW(5246, "福岡"), ROW(5410, "福岡")];

for (const width of [375, 1024]) {
  test(`${width}px: 支部が会場の県の選手にだけ「地元」が付き、支部は見出しの「?」の中に出る`, async ({ page }) => {
    await page.route(LITE, (route) => route.fulfill({ json: ROWS }));
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    const items = page.getByTestId("race-entrants").locator(".race-entrants__item");
    await expect(items).toHaveCount(6, { timeout: 60000 });
    const local = page.locator('.race-entrants [data-kind="local"]');
    await expect(local).toHaveCount(1, { timeout: 60000 });
    await expect(local).toHaveText("地元");
    await page.locator(".race-entrants__head .term-hint__button").click();
    const pop = page.locator(".term-hint__popover");
    await expect(pop).toContainText("地元: 選手の所属支部が、このレース場のある県の支部の選手です");
    await expect(pop).toContainText("埼玉支部");
    await expect(pop).not.toContainText("福岡支部");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("支部が取れない・会場の県でないときは地元の札も「?」の地元の説明も出ない", async ({ page }) => {
  await page.route(LITE, (route) => route.fulfill({ json: ROWS.map((r) => ({ ...r, branch: "福岡" })) }));
  await page.goto(RACE);
  await expect(page.getByTestId("race-entrants").locator(".race-entrants__item")).toHaveCount(6, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await expect(page.locator('.race-entrants [data-kind="local"]')).toHaveCount(0);
});
