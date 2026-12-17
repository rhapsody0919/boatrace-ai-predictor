// 選手・会場のページの表の字（オーナー判断 2026-12-16）: 1199px 以下は表の字を最小 11px、1200px 以上は 13px 未満を出さない。
// 直近の走（RecentRunsTable.css）・条件別の差（RacerConditionStats.css）・会場のコース別の差（VenueCourseTable.css）の
// 字は --font-size-table-min（design-tokens.css）。艇番の丸と「?」は共通部品で、レース詳細の PR（table-type-race）で直すので、ここでは数えない
import { test, expect } from "../fixtures.js";

const CASES = [
  ["/racer/4320", [".rrt-table", ".racer-return-rate-table"]],
  ["/racer/4586", [".rrt-table", ".racer-return-rate-table"]],
  ["/venue/2", [".venue-course-table"]],
  ["/venue/16", [".venue-course-table"]],
];
// 共通部品（レース詳細の PR で直す）と、既存の試験が元の値を固定している物（「?」は race-detail-readability-fixes が 10.4px、% の単位 .rbr-unit は lists-pc-13px が 0.8em）
const SHARED = ".term-hint__button, .rol-boat-badge, .rbr-unit";

/** 表の中の字（自分の文字を持つ見えている要素。svg の中は除く）の最小の px と、その要素の名前 */
const minFont = (page, selector) =>
  page.evaluate(([sel, skip]) => {
    let min = { px: 99, at: "" };
    for (const root of document.querySelectorAll(sel)) {
      if (!root.getBoundingClientRect().width) continue;
      for (const el of root.querySelectorAll("*")) {
        if (el.closest("svg") || el.closest(skip)) continue;
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        if (!el.getBoundingClientRect().width) continue;
        const px = parseFloat(getComputedStyle(el).fontSize);
        if (px < min.px) min = { px, at: `${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/)[0]}「${el.textContent.trim().slice(0, 8)}」` };
      }
    }
    return min;
  }, [selector, SHARED]);

/** 表（か表の形の箱）が包みより広いとき、隠れずに横へ送れて（auto・scroll）、table なら先頭の列が貼り付くか */
const scrollIssues = (page, selector) =>
  page.evaluate((sel) => {
    const issues = [];
    for (const root of document.querySelectorAll(sel)) {
      let w = root;
      for (let i = 0; i < 4 && w; i++, w = w.parentElement) {
        const ox = getComputedStyle(w).overflowX;
        if (ox === "visible") continue;
        if (w.scrollWidth > w.clientWidth + 1) {
          const first = root.tagName === "TABLE" ? root.querySelector("tr > :first-child") : null;
          const sticky = first ? getComputedStyle(first).position === "sticky" : true;
          if (!/auto|scroll/.test(ox)) issues.push(`${sel}: 包みが ${ox} で右が切れる`);
          else if (!sticky) issues.push(`${sel}: 横に送る表の先頭の列が貼り付かない`);
        }
        break;
      }
    }
    return issues;
  }, selector);

test.describe("レイアウト: 選手・会場の表の字の下限（2026-12-16）", () => {
  for (const [url, selectors] of CASES) {
    test(`${url}: 表の字が 1199px 以下で 11px 以上、1200px 以上で 13px 以上`, async ({ page }) => {
      test.setTimeout(180000);
      const wide = page.viewportSize().width >= 1200;
      await page.goto(url, { waitUntil: "domcontentloaded" });
      for (const sel of selectors) {
        await expect(page.locator(`${sel}:visible`).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      }
      // 閉じた <details> の中の表も測る
      await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
      for (const sel of selectors) {
        const m = await minFont(page, sel);
        expect(m.px, `${sel} の最小の字（${m.at}）`).toBeGreaterThanOrEqual(wide ? 12.95 : 10.95);
        expect(await scrollIssues(page, sel), `${sel} の横あふれ`).toEqual([]);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        "ページの横あふれ",
      ).toBeLessThanOrEqual(1);
    });
  }
});
