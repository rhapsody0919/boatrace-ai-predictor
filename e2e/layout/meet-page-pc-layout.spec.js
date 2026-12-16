// 節のページ（/venue/:code/meet/:date）の PC（1200px 以上）: 見えている字は 13px 以上、主な中身の右に 300px 以上の空きを残さない（pc-zero、オーナー承認 2026-12-05・12-09 の PC の字の段と幅）
// 当てる所は MeetPage.css・MeetRankingTable.css・MeetQualifiersSection.css
import { test, expect } from "../fixtures.js";
import { gotoAndSettle, OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const PATH = "/venue/16/meet/2026-09-28";
const MAX_RIGHT_GAP_PX = 300;

test.describe("レイアウト: 節のページの PC の字と幅", () => {
  test("1200px 以上は字が 13px 以上で、中身の右に 300px 以上の空きが無い", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で見る");
    await gotoAndSettle(page, PATH);
    await expect(page.locator(".meet-qualifiers").first()).toBeVisible();

    const small = await page.evaluate(() => {
      const root = document.querySelector(".meet-page");
      const out = [];
      for (const el of root.querySelectorAll("*")) {
        if (el.closest("svg")) continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const px = parseFloat(getComputedStyle(el).fontSize);
        if (px < 12.95) out.push(`${el.className || el.tagName} ${px}px`);
      }
      return [...new Set(out)];
    });
    expect(small, "13px 未満の字").toEqual([]);

    const gap = await page.evaluate(() => {
      const root = document.querySelector(".meet-page");
      const cs = getComputedStyle(root);
      const frameRight = root.getBoundingClientRect().right - parseFloat(cs.paddingRight);
      let right = 0;
      for (const el of root.querySelectorAll(".meet-ranking, .meet-ranking__table, .meet-qualifiers, .meet-page__source")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0) right = Math.max(right, r.right);
      }
      return { frameRight, right, frameWidth: root.getBoundingClientRect().width };
    });
    expect(gap.frameWidth, "本文の枠").toBeGreaterThanOrEqual(1088);
    expect(gap.frameRight - gap.right, "中身の右の空き").toBeLessThan(MAX_RIGHT_GAP_PX);
    expect(
      await page.evaluate((tol) => document.documentElement.scrollWidth <= window.innerWidth + tol, OVERFLOW_TOLERANCE_PX),
    ).toBe(true);
  });
});
