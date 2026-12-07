import { test, expect } from "./fixtures.js";

/**
 * 枠別情報の「直近の走6艇」（WakuRecentRunsSixBoats）で押して選んだ升の印は共通の .ind-selected（M 規則3、design-system.md 決まり3、オーナー 2026-12-07）。
 * 左右の --text-primary の線と薄い地。前の自前の outline は使わない。録画にある若松11R で、ライトとダークを見る。
 */
const RACE = "/race/2026-09-28-09-11?tab=waku";

for (const theme of ["light", "dark"]) {
  test(`${theme}: 直近の走6艇で選んだ升は共通の印（左右の線と薄い地）`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    const cells = page.locator(".wrrs .wrrs-row[data-boat='1'] .wrrs-cell:not(.is-empty)");
    await expect(cells.first()).toBeVisible({ timeout: 30000 });
    const cell = cells.last();
    await cell.click();
    await expect(cell).toHaveAttribute("aria-pressed", "true");
    await expect(cell).toHaveClass(/ind-selected/);
    await expect(cells.first()).not.toHaveClass(/ind-selected/);

    const look = await cell.evaluate((el) => {
      const s = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.color = "var(--text-primary)";
      el.appendChild(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      return { shadow: s.boxShadow, outline: s.outlineStyle, text };
    });
    expect(look.shadow).toContain(`${look.text} 2px 0px 0px 0px inset`);
    expect(look.shadow).toContain(`${look.text} -2px 0px 0px 0px inset`);
    expect(look.shadow).toMatch(/0px 0px 0px \d{3,}px inset/);
    // 自前の outline は描かない
    expect(look.outline).toBe("none");
  });
}
