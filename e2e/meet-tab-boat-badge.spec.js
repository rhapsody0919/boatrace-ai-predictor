import { test, expect } from "./fixtures.js";

/**
 * 今節タブ（6艇の推移の行・得点率早見の行）の艇番は、表・一覧の正の BoatBadge（丸）（M 規則4、design-system.md 決まり7、オーナー 2026-12-07）。
 * 前の自前の丸（.rmt-boat-chip の CSS）は使わない。1号艇は濃い輪郭、地は今までと同じ濃い色（3・4・6号艇）。録画にある若松2R の今節タブ。
 */
const RACE = "/race/2026-09-21-09-02";

for (const theme of ["light", "dark"]) {
  test(`${theme}: 今節タブの艇番は丸の BoatBadge`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
    const chips = page.locator(".rmt-boat-chip");
    await expect(chips.first()).toBeVisible({ timeout: 30000 });
    expect(await chips.count()).toBeGreaterThanOrEqual(6);
    const shapes = await chips.evaluateAll((els) =>
      els.map((el) => ({ badge: el.classList.contains("rol-boat-badge"), radius: getComputedStyle(el).borderTopLeftRadius })),
    );
    for (const s of shapes) {
      expect(s.badge).toBe(true);
      expect(s.radius).toBe("50%");
    }
    await expect(chips.filter({ hasText: /^1$/ }).first()).toHaveClass(/rol-boat-badge--white/);
    await expect(chips.filter({ hasText: /^3$/ }).first()).toHaveCSS("background-color", "rgb(198, 40, 40)");
  });
}
