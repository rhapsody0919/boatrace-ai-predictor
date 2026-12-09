import { test, expect } from "./fixtures.js";

/**
 * モーター一覧で他のタブから選んだ艇の行の印は共通の行の形 .ind-selected-row（M 規則3、design-system.md 決まり3、オーナー 2026-12-07）。
 * 全セルの上下の --text-primary の線と薄い地（ダークは 12%）。固定した枠・選手名の列にも同じ地が乗る。録画にある児島12R で、ライトとダークを見る。
 */
const RACE = "/race/2026-09-29-16-12?tab=motor&boat=3";

for (const theme of ["light", "dark"]) {
  test(`${theme}: モーター一覧で選んだ艇の行は共通の印（上下の線と薄い地）`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    const rows = page.locator(".mcc-list-table .motor-ranking-row");
    await expect(rows.first()).toBeVisible({ timeout: 90000 });
    const selected = page.locator(".mcc-list-table .motor-ranking-row.ind-selected-row");
    await expect(selected).toHaveCount(1);

    const looks = await selected.evaluate((tr) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--text-primary)";
      tr.appendChild(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      return { text, shadows: [...tr.children].slice(0, 4).map((td) => getComputedStyle(td).boxShadow) };
    });
    for (const shadow of looks.shadows) {
      expect(shadow).toContain(`${looks.text} 0px 2px 0px 0px inset`);
      expect(shadow).toContain(`${looks.text} 0px -2px 0px 0px inset`);
      expect(shadow).toMatch(/0px 0px 0px \d{3,}px inset/);
    }
    // 選んでいない行には付けない
    const other = await rows.first().evaluate((tr) => getComputedStyle(tr.children[0]).boxShadow);
    expect(other).not.toMatch(/0px 0px 0px \d{3,}px inset/);
  });
}

test("金（優出数・優勝数の1位）のセルがある行を選んでも、金の枠は残り行の上下の線が足される", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/race/2026-09-29-16-12?tab=motor&boat=1");
  const selected = page.locator(".mcc-list-table .motor-ranking-row.ind-selected-row");
  await expect(selected).toHaveCount(1, { timeout: 90000 });
  // 優出数・優勝数の最大にも金を付けない（M 規則2、H5 オーナー承認 12/9）。1号艇（優出数6・優勝数1の最大）を選んでも金の枠は無く、
  // 行の上下の線だけが付く。試験の名前は前のまま（guard-weakening が名前の消えた試験を弱めたと数えるため）
  await expect(selected.locator("td.motor-stat-rank1")).toHaveCount(0);
  await expect(page.locator(".mcc-list-table td.motor-stat-rank1")).toHaveCount(0);
  const shadow = await selected.locator("td").first().evaluate((td) => getComputedStyle(td).boxShadow);
  expect(shadow).toMatch(/0px 2px 0px 0px inset/);
});
