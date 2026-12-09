import { test, expect } from "./fixtures.js";

/**
 * 結果タブのスタート隊形の絵の艇番は、表・一覧の正の BoatBadge と同じ丸と地の色（M 規則4、design-system.md 決まり7、オーナー 2026-12-07）。
 * 前は角の丸い四角（rx 3）で、3・4・6号艇の地が公式の明るい色だった。録画にある戸田9R の結果タブ。
 */
const RACE = "/race/2026-09-19-02-09";

for (const theme of ["light", "dark"]) {
  test(`${theme}: 隊形の絵の艇番は丸で、3号艇の地は濃い赤`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: /^結果$/ }).click();
    const svg = page.locator(".rr-formation-svg");
    await expect(svg).toBeVisible({ timeout: 30000 });
    const badges = await svg.evaluate((el) =>
      [...el.querySelectorAll("g[data-boat]")].map((g) => {
        const rect = [...g.querySelectorAll("rect")].find((r) => r.getAttribute("x") === "48");
        return { boat: g.getAttribute("data-boat"), rx: rect.getAttribute("rx"), w: rect.getAttribute("width"), fill: getComputedStyle(rect).fill };
      }),
    );
    expect(badges.length).toBeGreaterThanOrEqual(6);
    for (const b of badges) expect(Number(b.rx) * 2).toBe(Number(b.w));
    expect(badges.find((b) => b.boat === "3").fill).toBe("rgb(198, 40, 40)");
  });
}
