import { test, expect } from "./fixtures.js";

/**
 * 枠別情報の艇の札（M 規則3・4、オーナー 2026-12-08「推奨案にする」）: 艇番はいつも表・一覧の正の BoatBadge（艇の色の丸）、
 * 選んだ札は塗らず共通の印 .ind-selected-chip（本文色の外側の線 2px）と太字。前は選んでいない札の艇番が灰の丸で、
 * 選んだ札だけ札全体を艇の色で塗っていた。録画にある戸田11R。
 */
for (const theme of ["light", "dark"]) {
  test(`${theme}: 艇番はいつも艇の色の丸、選んだ札は外側の線で塗らない`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto("/race/2026-09-27-02-11?tab=waku&boat=3");
    const chips = page.locator(".rwit-chip-row .rwit-boat-chip");
    await expect(chips).toHaveCount(6, { timeout: 30000 });
    const nums = chips.locator(".rwit-boat-chip-num");
    for (let i = 0; i < 6; i++) await expect(nums.nth(i)).toHaveClass(/rol-boat-badge/);
    // 選んでいない札の艇番も艇の色（3号艇でなく4号艇の濃い青）
    await expect(nums.nth(3)).toHaveCSS("background-color", "rgb(21, 101, 192)");

    const selected = chips.nth(2);
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await expect(selected).toHaveClass(/ind-selected-chip/);
    const look = await selected.evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--text-primary)";
      el.appendChild(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      const s = getComputedStyle(el);
      const other = getComputedStyle(el.parentElement.children[0]);
      return { outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, text, bg: s.backgroundColor, otherBg: other.backgroundColor };
    });
    expect(look.outline).toBe(`solid 2px ${look.text}`);
    // 札の地は選んでいない札と同じ（艇の色で塗らない）
    expect(look.bg).toBe(look.otherBg);

    // キーボードの焦点は内側の輪。選んでいない札の外側の線は透明で、選んだ印と同じ形の線を出さない（ファン評価 12/8 の P2）
    const other = chips.nth(4);
    await other.focus();
    await page.keyboard.press("Shift");
    const focus = await other.evaluate((el) => {
      const s = getComputedStyle(el);
      return { outlineColor: s.outlineColor, shadow: s.boxShadow };
    });
    expect(focus.outlineColor).toBe("rgba(0, 0, 0, 0)");
    expect(focus.shadow).toMatch(/0px 0px 0px 2px inset.*0px 0px 0px 4px inset/);
  });
}
