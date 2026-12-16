// PC（1200px 以上）で /holmes（シャーロックの組）の見えている字が 13px 以上。1199px は今のまま（艇番の札 12px）（オーナー承認 2026-12-09 の PC の字の段、2026-12-16 の PC の測り直しで 13px 未満が 8割と出た）
// 当てる所は HolmesSherlock.css・BoatChip.css（艇番の札は ほかの探偵の組と共通）。SVG は数えない
import { test, expect } from "../fixtures.js";

/** 見えている字の要素（自分の文字を持つ）のうち 13px 未満のもの。SVG の中は除く */
const smallTexts = (page) =>
  page.evaluate(() => {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest("svg")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 12.95) out.push(`${el.className || el.tagName}:${px}`);
    }
    return [...new Set(out)];
  });

test.describe("レイアウト: PC の /holmes の字（2026-12-16）", () => {
  test("/holmes: 1200px 以上は見えている字が 13px 以上、1199px は艇番の札が 12px のまま", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    await page.goto("/holmes", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".holmes-boat-chip").first()).toBeVisible({ timeout: 30000 });
    // 畳まれたレースの中の字も測る
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    expect(await smallTexts(page), "13px 未満の字").toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1199, height: 800 });
    const chip = await page.locator(".holmes-boat-chip").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(chip, "1199px の艇番の札").toBeCloseTo(12, 1);
  });
});
