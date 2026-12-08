import { test, expect } from "./fixtures.js";

/**
 * 思考アシストの6艇の盤で押して深掘りした艇の印は共通の .ind-selected（M 規則3、design-system.md 決まり3、オーナー 2026-12-07）。
 * 左右の --text-primary の線と薄い地。前の情報色（--color-info-text）の outline は使わない。録画にある福岡12R で、ライトとダークを見る。
 */
const RACE = "/race/2026-10-14-22-12/assist";

for (const theme of ["light", "dark"]) {
  test(`${theme}: 思考アシストで深掘りした艇は共通の印（左右の線と薄い地）`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE, { waitUntil: "domcontentloaded" });
    const buttons = page.locator(".ta-boat-btn");
    await expect(buttons.first()).toBeVisible({ timeout: 60000 });
    const btn = buttons.nth(3);
    await btn.click();
    await expect(btn).toHaveAttribute("aria-current", "true");
    await expect(btn).toHaveClass(/ind-selected/);
    await expect(buttons.nth(0)).not.toHaveClass(/ind-selected/);

    const look = await btn.evaluate((el) => {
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
    // 情報色の outline は描かない
    expect(look.outline).toBe("none");
  });
}
