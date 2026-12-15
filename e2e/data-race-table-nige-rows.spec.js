// データ出走表の決まり手型の行を、逃げ率（1コース）・逃がし率（2コース）の2行に替えた（オーナー 2026-12-15）。
// 6艇それぞれの選手本人の、そのレースより前の走（当社データ全期間）から数える。値は率＋走数、30走未満は薄い色、
// 期間と定義・全国の値は行名の「?」。若松9R 2026-10-09（録画）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

const RACE = "/race/2026-10-09-20-09";

for (const width of [375, 1440]) {
  test(`決まり手型の行は無く、逃げ率・逃がし率の2行に率と走数が出る ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const table = page.locator("#data-race-table");
    await expect(table).toBeVisible({ timeout: 30000 });
    await expect(table.locator(".drt-label-full", { hasText: "決まり手型" })).toHaveCount(0);
    const nige = table.locator("tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: /^逃げ率（1コース）$/ }) });
    const nigashi = table.locator("tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: /^逃がし率（2コース）$/ }) });
    // 1号艇は 55%・65走（65走で30走以上なので濃い色）、2号艇は 36%・22走（22走で薄い色）
    const nigeCells = nige.locator("td");
    await expect(nigeCells.nth(1)).toContainText("55%", { timeout: 30000 });
    await expect(nigeCells.nth(1)).toContainText("65走中");
    await expect(nigeCells.nth(1).locator(".drt-value--muted")).toHaveCount(0);
    // 逃げ率の下に、同じ走の1着率を添える。逃げで勝った走は1着の走に含まれるので、どの艇でも逃げ率は1着率以下
    for (let i = 1; i <= 6; i += 1) {
      const text = await nigeCells.nth(i).innerText();
      const m = text.match(/(\d+)%[\s\S]*1着\s*(\d+)%/);
      if (m) expect(Number(m[1])).toBeLessThanOrEqual(Number(m[2]));
    }
    await expect(nigeCells.nth(1)).toContainText(/1着\s*\d+%/);
    await expect(nigashi.locator("td").nth(1)).not.toContainText("1着");
    await expect(nigeCells.nth(2)).toContainText("36%");
    await expect(nigeCells.nth(2)).toContainText("22走中");
    await expect(nigeCells.nth(2).locator(".drt-value--muted")).toHaveCount(1);
    const nigashiCells = nigashi.locator("td");
    await expect(nigashiCells.nth(1)).toContainText("60%");
    await expect(nigashiCells.nth(1)).toContainText("45走中");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("逃げ率・逃がし率の「?」に、集計期間・定義・全国の値が出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const table = page.locator("#data-race-table");
  await expect(table).toBeVisible({ timeout: 30000 });
  const popover = page.locator(".term-hint__popover");
  for (const [label, text] of [
    ["逃げ率（1コース）", "決まり手が逃げで1着を取った走の割合"],
    ["逃がし率（2コース）", "1コースの艇に逃げで1着を取られた走の割合"],
  ]) {
    const row = table.locator("tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: new RegExp(`^${label}$`) }) });
    const button = row.locator(".term-hint__button").first();
    await expect(button).toBeVisible({ timeout: 30000 });
    await button.click();
    await expect(popover.locator(".term-hint__period")).toContainText("選手本人 当社データ");
    await expect(popover.locator(".term-hint__period")).toContainText("全国");
    await expect(popover).toContainText(text);
    await expect(popover).toContainText("全国では");
    if (label.startsWith("逃げ率")) await expect(popover).toContainText("逃げ率は1着率を超えません");
    await button.click();
    await expect(popover).toHaveCount(0);
  }
});
