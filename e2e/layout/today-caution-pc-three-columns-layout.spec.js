// /today のイン崩れ注意度は 1280px 以上で「崩れやすい｜堅め｜会場の表」の3列にし、結果を保証しない断りを左の2列（崩れやすい・堅め）の下に1つ出す（オーナー承認 2026-12-11）。1279px 以下・スマホは今の形（断りは「堅め」の一覧の下）
// 当てる所は InCautionDigestSections.css・MorningDataDigest.css の @media (min-width: 1280px)
import { test, expect } from "../fixtures.js";

const measure = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-testid="today-in-caution"]');
    const rect = (e) => (e ? e.getBoundingClientRect() : null);
    const sections = [...box.querySelectorAll(".today-caution-split__list > .digest-section")].map(rect);
    const venues = rect(box.querySelector(".today-caution-split__venues"));
    const shown = (sel) =>
      [...box.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== "hidden");
    const wide = shown(".today-caution-split__disclaimer-wide");
    const inList = shown(".today-caution-split__list .today-caution-races__disclaimer");
    // 見出しの「レース?」が1行に収まるか（「?」だけが次の行に落ちない）
    const tails = [...box.querySelectorAll(".today-caution-split__tail")].map((t) => t.getClientRects().length);
    return {
      box: rect(box),
      sections,
      venues,
      wide: wide.map(rect),
      wideText: wide.map((e) => e.textContent),
      inListCount: inList.length,
      tails,
      // 欄の次に来る要素の上端（広告は同意が無いと出ないので、見える物のうち最初）
      nextTop: (() => {
        let e = box.nextElementSibling;
        while (e && e.getBoundingClientRect().height === 0) e = e.nextElementSibling;
        return e ? e.getBoundingClientRect().top : Infinity;
      })(),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe("レイアウト: /today のイン崩れ注意度の PC の3列", () => {
  test("1280px 以上は3列で断りが左の2列の下、1279px と 375px は今の形", async ({ page }) => {
    test.skip(page.viewportSize().width < 1280, "PC の組で幅を変えて見る");
    test.setTimeout(120000);
    await page.goto("/today", { waitUntil: "domcontentloaded" });
    const box = page.locator('[data-testid="today-in-caution"]');
    await expect(box.locator(".today-caution-split__list > .digest-section")).toHaveCount(2, { timeout: 60000 });

    const pc = await measure(page);
    const [high, low] = pc.sections;
    // 3つが同じ段に、左から崩れやすい・堅め・会場の表
    expect(Math.abs(high.top - low.top), "崩れやすいと堅めの上端").toBeLessThan(2);
    expect(Math.abs(high.top - pc.venues.top), "一覧と会場の表の上端").toBeLessThan(2);
    expect(high.right).toBeLessThanOrEqual(low.left);
    expect(low.right).toBeLessThanOrEqual(pc.venues.left);
    // 断りは1つだけ見え、文が欠けない
    expect(pc.inListCount, "一覧の中の断りは隠す").toBe(0);
    expect(pc.wide).toHaveLength(1);
    expect(pc.wideText[0]).toContain("今日の結果を保証するものではありません");
    // 断りは崩れやすい・堅めの2列にまたがり、一覧のすぐ下（会場の表の下端を待たない）。次の節とは欄の下の余白で離す
    expect(Math.abs(pc.wide[0].left - high.left), "断りの左端").toBeLessThan(2);
    expect(Math.abs(pc.wide[0].right - low.right), "断りの右端").toBeLessThan(2);
    expect(pc.wide[0].top).toBeGreaterThanOrEqual(Math.max(high.bottom, low.bottom) - 1);
    expect(pc.wide[0].top - Math.max(high.bottom, low.bottom), "断りと一覧の間").toBeLessThan(24);
    expect(pc.nextTop - pc.box.bottom, "欄と次の節の間").toBeGreaterThanOrEqual(20);
    expect(pc.tails.every((n) => n === 1), "見出しの「レース?」が1行").toBe(true);
    expect(pc.pageOverflow).toBeLessThanOrEqual(0);

    for (const w of [1279, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(300);
      const m = await measure(page);
      expect(m.wide, `${w}px は全幅の断りを出さない`).toHaveLength(0);
      expect(m.inListCount, `${w}px は堅めの一覧の下に断り`).toBe(1);
      expect(m.sections[1].top, `${w}px は崩れやすいと堅めを縦に積む`).toBeGreaterThan(m.sections[0].bottom - 1);
      expect(m.pageOverflow).toBeLessThanOrEqual(0);
    }
  });
});
