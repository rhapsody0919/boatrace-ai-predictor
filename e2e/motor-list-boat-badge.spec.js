import { test, expect } from "./fixtures.js";

/**
 * モーター一覧の枠の列の艇番は、表・一覧の正の BoatBadge（丸）（M 規則4、design-system.md 決まり7、オーナー 2026-12-07）。
 * 前の四角の札（App.css の .rr-boat-chip:not(.rol-boat-badge)）は使わない。地は結果の表と同じ濃い色（3・4・6号艇）、
 * 1号艇は濃い輪郭。録画にある児島12R のモータータブ。
 */
const RACE = "/race/2026-09-29-16-12?tab=motor";

for (const theme of ["light", "dark"]) {
  test(`${theme}: モーター一覧の枠の列は丸の BoatBadge`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    const chips = page.locator(".mcc-list-table .rr-boat-chip");
    await expect(chips.first()).toBeVisible({ timeout: 90000 });
    await expect(chips).toHaveCount(6);
    const shapes = await chips.evaluateAll((els) =>
      els.map((el) => ({ badge: el.classList.contains("rol-boat-badge"), radius: getComputedStyle(el).borderTopLeftRadius })),
    );
    for (const s of shapes) {
      expect(s.badge).toBe(true);
      expect(s.radius).toBe("50%");
    }
    await expect(chips.filter({ hasText: /^1$/ })).toHaveClass(/rol-boat-badge--white/);
    await expect(chips.filter({ hasText: /^3$/ })).toHaveCSS("background-color", "rgb(198, 40, 40)");
  });
}
