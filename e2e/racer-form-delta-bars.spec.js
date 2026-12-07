// T-20 案A（オーナー 2026-12-07）: 選手調子は6艇の「全国勝率の約90日前との差」を、0 を中央にした左右の棒で並べる。
// 差は符号つきの数字で、↑↓・上下の色・最良の金枠は付けない（plan.md §14、M 規則2）。今の値と約90日前の値は数字で添える
import { test, expect } from "./fixtures.js";

const URL = "/winning-technique?venue_code=4&race_id=2026-07-30-04-01&tab=racer";

for (const width of [375, 1440]) {
  test(`${width}px: 選手調子は差の棒で、符号つきの数字と今・約90日前の値を出し、金と矢印を付けない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(URL);
    const rows = page.locator(".rfd-row");
    await expect(rows).toHaveCount(6, { timeout: 30000 });

    // 差は符号つき（+ / − / ±、ASCII の - も許す）の小数2桁。矢印は無い
    const deltas = await page.locator(".rfd-delta").allTextContents();
    expect(deltas.length).toBeGreaterThan(0);
    for (const d of deltas) expect(d).toMatch(/^[+\-−±]\d+\.\d{2}$/);
    await expect(page.locator(".rfd")).not.toContainText(/[↑↓→]/);
    await expect(page.locator(".rfd .ind-best")).toHaveCount(0);

    // 棒の向きは差の符号と同じ（正は中央より右、負は左）
    const sides = await rows.evaluateAll((els) =>
      els.flatMap((el) => {
        const bar = el.querySelector(".rfd-bar");
        const axis = el.querySelector(".rfd-axis");
        const d = el.querySelector(".rfd-delta");
        if (!bar || !d) return [];
        const b = bar.getBoundingClientRect();
        const a = axis.getBoundingClientRect().left;
        const negative = /^[-−]/.test(d.textContent);
        return [{ negative, right: b.left >= a - 1, left: b.right <= a + 1 }];
      }),
    );
    for (const s of sides) expect(s.negative ? s.left : s.right).toBe(true);

    // 今の全国勝率と約90日前の値は数字で出る
    await expect(rows.first().locator(".rfd-current")).toHaveText(/^\d+\.\d{2}$/);
    await expect(page.locator(".rfd-past").first()).toContainText(/約90日前 \d+\.\d{2}|データなし/);

    // 説明と差の決め方は見出しの「?」の中
    await page.locator(".rfd-title button").click();
    await expect(page.getByRole("note")).toContainText("90〜104日前");

    // 横にはみ出さない
    const overflow = await page.locator(".rfd").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test("選手の行を押すと節ごとの推移へ入る", async ({ page }) => {
  await page.goto(URL);
  const row = page.locator(".rfd-row:not([disabled])").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await row.click();
  await expect(page.locator(".rfd")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /一覧に戻る|戻る/ }).first()).toBeVisible();
});
