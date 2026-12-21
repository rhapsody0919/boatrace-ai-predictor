import { test, expect } from "./fixtures.js";

/**
 * 押して選んだ艇の印は共通の .ind-selected 1つ（M 規則3、design-system.md 決まり3、オーナー 2026-12-07）。
 * 左右の --text-primary の線と薄い地（ダークは 12%）。金（最良）と重なったセルは金の地と枠に左右の線を足す。
 * 最初の使い先は出走表（BoatCompareTable）。録画にある若松9R。
 */
const RACE = "/race/2026-10-09-20-09";

const columnCells = (table, n) =>
  table.locator(`tbody tr td.drt-cell:nth-child(${n + 1})`);

for (const theme of ["light", "dark"]) {
  test(`${theme}: 出走表で選んだ艇の列は共通の印（左右の線と薄い地）、金と重なっても金の枠は残る`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(`${RACE}?boat=3`, { waitUntil: "domcontentloaded" });
    await page.locator(".race-tabs-btn", { hasText: /^基本情報$/ }).click();
    const table = page.locator(".data-race-table .drt-table");
    await expect(table).toBeVisible({ timeout: 60000 });
    const selected = columnCells(table, 3);
    await expect(selected.first()).toHaveClass(/ind-selected/);
    await expect(columnCells(table, 2).first()).not.toHaveClass(/ind-selected/);

    const look = (loc) =>
      loc.evaluate((el) => {
        const s = getComputedStyle(el);
        const probe = document.createElement("span");
        probe.style.color = "var(--text-primary)";
        el.appendChild(probe);
        const text = getComputedStyle(probe).color;
        probe.remove();
        return { shadow: s.boxShadow, text };
      });
    // 金と重ならないセル: 左右の2px の線（本文の色）と、地の塗り（100vmax の inset）
    const plain = table.locator("tbody tr td.drt-cell.ind-selected:not(.drt-best)");
    const p = await look(plain.first());
    expect(p.shadow).toContain(`${p.text} 2px 0px 0px 0px inset`);
    expect(p.shadow).toContain(`${p.text} -2px 0px 0px 0px inset`);
    expect(p.shadow).toMatch(/0px 0px 0px \d{3,}px inset/);

    // 金と重なったセル（あれば）: 金の枠（1px）も残る
    const both = table.locator("td.drt-cell.drt-best.ind-selected");
    if ((await both.count()) > 0) {
      const b = await look(both.first());
      expect(b.shadow).toContain(`${b.text} 2px 0px 0px 0px inset`);
      expect(b.shadow).toMatch(/0px 0px 0px 1px inset/);
    }
  });
}
