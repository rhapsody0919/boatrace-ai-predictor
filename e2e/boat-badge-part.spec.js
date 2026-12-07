import { test, expect } from "./fixtures.js";

/**
 * 表・一覧の艇番の正は BoatBadge 1つ（M 規則4、design-system.md 決まり7、オーナー 2026-12-07）。
 * 地は四角の札（getBoatChipBackground）と同じで、白文字を載せる3・4・6号艇だけ濃い色。1号艇の白い丸は輪郭を濃くする。
 * レース詳細の出走6艇（児島12R、確定済み）で、ライトとダークを見る。
 */
const RACE = "/race/2026-09-29-16-12";

const backgrounds = {
  1: "rgb(255, 255, 255)",
  2: "rgb(0, 0, 0)",
  3: "rgb(198, 40, 40)",
  4: "rgb(21, 101, 192)",
  5: "rgb(253, 216, 53)",
  6: "rgb(46, 125, 50)",
};

for (const theme of ["light", "dark"]) {
  test(`${theme}: 出走6艇の艇番は濃い地、1号艇の白い丸は輪郭が濃い`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(RACE);
    const badges = page.getByTestId("race-entrants").locator(".rol-boat-badge");
    await expect(badges).toHaveCount(6, { timeout: 30000 });
    for (const [n, bg] of Object.entries(backgrounds)) {
      await expect(badges.nth(Number(n) - 1)).toHaveCSS("background-color", bg);
      await expect(badges.nth(Number(n) - 1)).toHaveCSS("color", ["1", "5"].includes(n) ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
    }
    // 1号艇の輪郭は本文の2番目の色（--text-secondary）。ほかの艇は今の細い罫線のまま
    const colors = await badges.evaluateAll((els) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--text-secondary)";
      document.body.appendChild(probe);
      const secondary = getComputedStyle(probe).color;
      probe.remove();
      return { secondary, first: getComputedStyle(els[0]).borderTopColor, second: getComputedStyle(els[1]).borderTopColor };
    });
    expect(colors.first).toBe(colors.secondary);
    expect(colors.second).not.toBe(colors.secondary);
  });
}
