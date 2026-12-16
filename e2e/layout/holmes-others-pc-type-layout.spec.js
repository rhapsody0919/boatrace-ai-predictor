// PC（1200px 以上）で /holmes のワトソン・アドラー・マイクロフトの組の見えている字が 13px 以上（オーナー承認 2026-12-09 の PC の字の段）。1199px 以下は今のまま
// 当てる所は HolmesWatson.css・HolmesAdler.css・HolmesMycroft.css（艇番の札 BoatChip.css は共通）。SVG は数えない。シャーロックの組は holmes-pc-type-layout.spec.js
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

const TABS = [
  { label: "ワトソン", stat: ".watson-stat" },
  { label: "アドラー", stat: ".adler-stat" },
  { label: "マイクロフト", stat: ".mycroft-stat" },
];

test.describe("レイアウト: PC の /holmes ワトソン・アドラー・マイクロフトの字（2026-12-16）", () => {
  for (const { label, stat } of TABS) {
    test(`/holmes ${label}: 1200px 以上は見えている字が 13px 以上`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で見る");
      await page.goto("/holmes", { waitUntil: "domcontentloaded" });
      await page.click(`.holmes-tab:has-text("${label}")`);
      await expect(page.locator(stat).first()).toBeVisible({ timeout: 30000 });
      // 畳まれたレースの中の字も測る
      await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
      expect(await smallTexts(page), "13px 未満の字").toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    });
  }
});
