import { test, expect } from "./fixtures.js";

/**
 * 結果の表と払戻金の組番の艇番は、表・一覧の正の BoatBadge（丸）（M 規則4、design-system.md 決まり7、オーナー 2026-12-07）。
 * 前の四角の札（.rr-boat-chip の自前の見た目）は使わない。地の色は今までと同じ濃い色（3・4・6号艇）。録画にある戸田9R の結果タブ。
 */
const RACE = "/race/2026-09-19-02-09";

for (const theme of ["light", "dark"]) {
  test(`${theme}: 結果の表と払戻金の艇番は丸の BoatBadge`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: /^結果$/ }).click();
    const chips = page.locator(".rr-boat-chip");
    await expect(chips.first()).toBeVisible({ timeout: 30000 });
    // 着順の表の6艇と、払戻金の組番の艇番が全部 BoatBadge。
    // 最初の札が見えた時点では描画の途中で、数えると3個のことがあった（夜間の全件 12/22・12/24 に赤、回し直しで緑）。揃うまで数え直す
    await expect.poll(() => chips.count(), { timeout: 30000 }).toBeGreaterThan(6);
    const shapes = await chips.evaluateAll((els) =>
      els.map((el) => ({ badge: el.classList.contains("rol-boat-badge"), radius: getComputedStyle(el).borderTopLeftRadius })),
    );
    for (const s of shapes) {
      expect(s.badge).toBe(true);
      expect(s.radius).toBe("50%");
    }
    const three = chips.filter({ hasText: /^3$/ }).first();
    await expect(three).toHaveCSS("background-color", "rgb(198, 40, 40)");
  });
}
