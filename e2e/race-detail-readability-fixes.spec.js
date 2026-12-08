// レース詳細の読みにくさの直し（実測 2026-12-08）: ダークの戻るリンク・期間の札の字が地と見分けられ、出走表データの「?」が 375px で 10.4px
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

/** 要素の字の色と、上へたどって最初に塗られた背景とのコントラスト比 */
const contrast = (locator) =>
  locator.evaluate((el) => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    let bg = [255, 255, 255];
    for (let e = el; e; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor);
      if (c.length >= 3 && (c.length < 4 || c[3] > 0.5)) {
        bg = c.slice(0, 3);
        break;
      }
    }
    const [a, b] = [lum(rgb(getComputedStyle(el).color).slice(0, 3)), lum(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });

test.describe("レース詳細の読みにくさの直し", () => {
  test("ダーク: 戻るリンクと期間の札（選んだ物）の字は地と比 4.5 以上", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ryujin-radar-theme", "dark"));
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const back = page.locator(".race-detail-page-v2 .back-link").first();
    await expect(back).toBeVisible({ timeout: 30000 });
    expect(await contrast(back), "戻るリンク").toBeGreaterThanOrEqual(4.5);

    const chip = page.locator(".rbit-chip.is-active").first();
    await expect(chip).toBeVisible({ timeout: 30000 });
    expect(await contrast(chip), "基本情報の札").toBeGreaterThanOrEqual(4.5);

    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).first().click();
    const waku = page.locator(".rwit-chip.is-active").first();
    await expect(waku).toBeVisible({ timeout: 30000 });
    expect(await contrast(waku), "枠別情報の札").toBeGreaterThanOrEqual(4.5);
  });

  test("375px: 出走表データの行見出しの「?」の字は 10.4px（ほかの「?」と同じ）", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const hint = page.locator(".drt-label-cell .term-hint__button").first();
    await expect(hint).toBeVisible({ timeout: 30000 });
    const px = await hint.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(px).toBeCloseTo(10.4, 1);
  });
});
