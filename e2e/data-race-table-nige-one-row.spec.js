// データ出走表の逃げ率・逃がし率を1行にまとめた（オーナー 2026-12-17）。コースは艇番（枠なりの想定コース）で、
// 1号艇は1コースの逃げ率、2〜6号艇はそのコースの逃がし率（1コースの艇に逃げで1着を取られた走の割合）。
// 値の下に改行して全国の値を「(53%)」で出す。若松9R 2026-10-09（録画）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

const RACE = "/race/2026-10-09-20-09";
// 録画の値。2号艇の 52%・27走は、2行だった頃の「逃がし率（2コース）」の2号艇と同じ走
const EXPECTED = [
  { pct: "55%", runs: "65走中", muted: false, win: true },
  { pct: "52%", runs: "27走中", muted: true },
  { pct: "59%", runs: "17走中", muted: true },
  { pct: "60%", runs: "30走中", muted: false },
  { pct: "42%", runs: "36走中", muted: false },
  { pct: "54%", runs: "50走中", muted: false },
];

async function openRow(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const table = page.locator("#data-race-table");
  await expect(table).toBeVisible({ timeout: 30000 });
  return { table, row: table.locator("tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: /^逃げ率・逃がし率$/ }) }) };
}

for (const width of [375, 1440]) {
  test(`逃げ率・逃がし率は1行で、1号艇は逃げ率、2〜6号艇はそのコースの逃がし率、全国は (53%) ${width}px`, async ({ page }) => {
    const { table, row } = await openRow(page, width);
    await expect(row).toHaveCount(1);
    await expect(table.locator(".drt-label-full", { hasText: /^逃げ率（1コース）$|^逃がし率（2コース）$/ })).toHaveCount(0);
    // 行名の下に札を置かない（説明は「?」の中。375px で行名の欄が縦に伸びないように、オーナー 2026-12-17）
    await expect(row.locator(".drt-label-note")).toHaveCount(0);
    const cells = row.locator("td");
    for (const [i, e] of EXPECTED.entries()) {
      const cell = cells.nth(i + 1);
      await expect(cell).toContainText(e.pct, { timeout: 30000 });
      await expect(cell).toContainText(e.runs);
      // 全国の値は値のすぐ下の段（改行）に「(53%)」の形
      await expect(cell.locator(".drt-nige-national")).toHaveText("(53%)");
      expect(await cell.locator(".drt-value").innerText()).toMatch(new RegExp(`^${e.pct}\\n\\(53%\\)\\n`));
      await expect(cell.locator(".drt-value--muted")).toHaveCount(e.muted ? 1 : 0);
      // 1着率は1号艇（逃げ率）だけ。逃げで勝った走は1着に含まれるので逃げ率以上
      if (e.win) {
        const m = (await cell.innerText()).match(/(\d+)%[\s\S]*1着\s*(\d+)%/);
        expect(Number(m[1])).toBeLessThanOrEqual(Number(m[2]));
      } else {
        await expect(cell).not.toContainText("1着");
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("逃げ率・逃がし率の「?」に、集計期間・両方の定義・全国の値が出る", async ({ page }) => {
  const { row } = await openRow(page, 375);
  const button = row.locator(".term-hint__button").first();
  await expect(button).toBeVisible({ timeout: 30000 });
  await button.click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover.locator(".term-hint__period")).toContainText("選手本人 当社データ");
  await expect(popover.locator(".term-hint__period")).toContainText("全国");
  await expect(popover).toContainText("決まり手が逃げで1着を取った走の割合");
  await expect(popover).toContainText("1コースの艇に逃げで1着を取られた走の割合");
  await expect(popover).toContainText("2〜6号艇の値は「1号艇に逃げられた率」");
  await expect(popover).toContainText("値のすぐ下の（）は全国の値");
  await expect(popover).toContainText("全国の値で53%");
  await expect(popover).toContainText("逃げ率は1着率を超えません");
  await button.click();
  await expect(popover).toHaveCount(0);
});
