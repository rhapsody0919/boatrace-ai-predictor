// PC（1200px 以上）で /races・/blog・/winning-technique の見えている字が 13px 未満にならず、注・札は 14px 以上。1199px 以下は今のまま（オーナー承認 2026-12-09 の PC の字の段、2026-12-16 の PC の測り直し）
// 当てる所は RaceHistory.css・Blog.css・WinningTechniqueAnalysis.css・VenueCharacteristicsDetails.css（直書きの rem を --font-size-* へ）
import { test, expect } from "../fixtures.js";

/** 見えていて自分の文字を持つ要素のうち、画面の上の字が max px 未満のものの「セレクタ: 字」。svg の中は倍率を掛ける */
const small = (page, max) =>
  page.evaluate((limit) => {
    const out = new Set();
    for (const el of document.body.querySelectorAll("*")) {
      if (!el.getBoundingClientRect().width) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      const m = el.closest("svg") && el.getScreenCTM ? el.getScreenCTM() : null;
      const fs = parseFloat(cs.fontSize) * (m ? Math.hypot(m.a, m.b) : 1);
      if (fs < limit) out.add(`${el.tagName.toLowerCase()}${[...el.classList].map((c) => "." + c).join("")}: ${fs.toFixed(1)}px`);
    }
    return [...out].sort();
  }, max);

// [ページ, 見えるのを待つ所, 14px 以上の注・札, 1199px の元の値（null は見ない）]
const CASES = [
  ["/races", ".race-count", [[".race-count", 13.6], [".race-history-note", 12.8]]],
  ["/blog", ".blog-grid .tag", [[".blog-grid .tag", 13.6], [".category-badge", 13.6], [".new-badge", 11.2]]],
  ["/winning-technique", ".analysis-group-chip", [[".analysis-group-chip", 13.6], [".winning-technique-table th", 13.6]]],
];

const sizeOf = (page, sel) =>
  page.evaluate(
    (s) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width > 0).map((e) => parseFloat(getComputedStyle(e).fontSize)),
    sel,
  );

test.describe("レイアウト: PC の /races・/blog・分析の小さい字（2026-12-16） @blog", () => {
  for (const [url, ready, parts] of CASES) {
    test(`${url}: 1200px 以上で 13px 未満が無く注・札は 14px 以上、1199px は今のまま`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await expect(page.locator(ready).first(), `${ready} が見える`).toBeVisible({ timeout: 30000 });
      for (const [sel] of parts) {
        const sizes = await sizeOf(page, sel);
        if (sizes.length) expect.soft(Math.min(...sizes), `${sel} の字`).toBeGreaterThanOrEqual(13.95);
      }
      expect.soft(await small(page, 12.95), `${url} の 13px 未満`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1199, height: 800 });
      for (const [sel, px] of parts) {
        const sizes = await sizeOf(page, sel);
        if (px !== null && sizes.length) expect(Math.max(...sizes), `${sel} の 1199px`).toBeCloseTo(px, 0);
      }
    });
  }
});
