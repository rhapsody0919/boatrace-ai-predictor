import { test, expect } from "./fixtures.js";

/**
 * 直近の走の棒（RecentRunsBar）で押して選んだ走の印は共通の .ind-selected（M 規則3、design-system.md 決まり3、オーナー 2026-12-07）。
 * 左右の --text-primary の線と薄い地。前の副色（--brand-accent-secondary）の枠は使わない。録画にある若松11R の枠別情報で、ライトとダークを見る。
 */
const RACE = "/race/2026-09-28-09-11?tab=waku";

for (const theme of ["light", "dark"]) {
  test(`${theme}: 直近の走の棒で選んだ走は共通の印（左右の線と薄い地）`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    await page.locator(".rwit-today-label-button").first().click();
    const items = page.locator(".rwit-expanded .rrb-item");
    await expect(items.first()).toBeVisible({ timeout: 30000 });
    const tile = items.last();
    await tile.click();
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    await expect(tile).toHaveClass(/ind-selected/);
    await expect(items.first()).not.toHaveClass(/ind-selected/);

    const look = await tile.evaluate((el) => {
      const s = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.color = "var(--text-primary)";
      el.appendChild(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      return { shadow: s.boxShadow, border: s.borderTopColor, text };
    });
    expect(look.shadow).toContain(`${look.text} 2px 0px 0px 0px inset`);
    expect(look.shadow).toContain(`${look.text} -2px 0px 0px 0px inset`);
    expect(look.shadow).toMatch(/0px 0px 0px \d{3,}px inset/);
    // 枠は押していない走と同じ（副色の枠を描かない）
    const other = await items.first().evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(look.border).toBe(other);
  });
}
