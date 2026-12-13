// PC（1200px 以上）で /poirot の艇番・信頼度の札・α の札が 13px 以上で、艇番の字は箱に収まる。1199px は今のまま（オーナー承認 2026-12-09 の PC の字の段、2026-12-12 の PC の測り直しで 13px 未満と出た字）
// 当てる所は Poirot.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

/** 見えている要素の字の大きさ（px） */
const sizes = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    selector,
  );

const PARTS = [".poirot-prob-chip .boat-i", ".poirot-conf-badge", ".poirot-alpha-badge"];

test.describe("レイアウト: PC の /poirot の札の字（2026-12-12）", () => {
  test("/poirot: 艇番・信頼度・α の札は 1200px 以上で 13px 以上、1199px は今のまま", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    await page.goto("/poirot", { waitUntil: "domcontentloaded" });
    for (const sel of PARTS) {
      await expect(page.locator(sel).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
    }
    const box = await page.locator(".poirot-prob-chip .boat-i").first().evaluate((el) => ({ w: el.clientWidth, sw: el.scrollWidth, h: el.clientHeight, sh: el.scrollHeight }));
    expect(box.sw, "艇番の箱の横").toBeLessThanOrEqual(box.w);
    expect(box.sh, "艇番の箱の縦").toBeLessThanOrEqual(box.h);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1199, height: 800 });
    for (const sel of PARTS) expect(Math.max(...(await sizes(page, sel))), `${sel} の 1199px`).toBeCloseTo(12, 1);
  });
});
