// レース詳細の表の字（オーナー判断 2026-12-16）: 1199px 以下は表の字を最小 11px、1200px 以上は 13px 未満を出さない。
// 艇番の丸（BoatBadge.css）・結果の表（App.css の rr-*）・枠別の表（RaceStConsiderationCard.css）の
// 字は --font-size-table-min（design-tokens.css）。「?」の丸（TermHintButton.css）は 375px で 10.4px のまま（race-detail-readability-fixes.spec.js が 10.4px を固定しているので数えない）。ページは横にはみ出さず、表が枠より広がるなら横に送る（先頭の列は貼り付く）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-29-16-12";
// [URL, 表の外枠のセレクタたち]
const CASES = [
  [`${RACE}?tab=basic`, [".race-entrants", ".drt-table"]],
  [`${RACE}?tab=beforeInfo`, [".drt-table"]],
  [`${RACE}?tab=waku`, [".rsc-grid", ".wrrs-grid"]],
  [`${RACE}?tab=result`, [".rr-table", ".rr-payout-table"]],
  ["/race/2026-09-23-09-12?tab=meet", [".rmt-compare"]],
  ["/outcome-distribution", [".tfg"]],
];

/** 表の中の字（自分の文字を持つ見えている要素。svg の中は除く）の最小の px と、その要素の名前 */
const minFont = (page, selector) =>
  page.evaluate((sel) => {
    const skip = ".term-hint__button";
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
  }, selector);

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

/** 展示タイムの図が描かれていて、箱（カード）より広くない */
const chartFits = (page) =>
  page.evaluate(() => {
    const card = document.querySelector(".rbi-chart-card");
    const chart = card?.querySelector(".recharts-wrapper");
    return !!chart && chart.getBoundingClientRect().width <= card.clientWidth;
  });

test.describe("レイアウト: レース詳細の表の字の下限（2026-12-16）", () => {
  for (const [url, selectors] of CASES) {
    test(`${url}: 表の字が 1199px 以下で 11px 以上、1200px 以上で 13px 以上`, async ({ page }) => {
      test.setTimeout(180000);
      const wide = page.viewportSize().width >= 1200;
      await page.goto(url, { waitUntil: "domcontentloaded" });
      for (const sel of selectors) {
        await expect(page.locator(`${sel}:visible`).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      }
      // 直前情報の図（recharts）は、付いた直後の1コマだけ列が分かれる前の幅で描かれ、ページが横にあふれる
      // （CI の 495px・195px）。図が箱に収まってから測る
      if (url.endsWith("tab=beforeInfo")) {
        await expect.poll(() => chartFits(page), "直前情報の図が箱に収まる").toBe(true);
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
