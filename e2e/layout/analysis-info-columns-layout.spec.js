// /winning-technique の下の説明の箱（データの見方・活用のポイント・解説記事・注意事項）は、PC（1200px 以上）で2列に並び、1199px 以下は今の1列のまま（オーナー 2026-12-16「分析ツール全体が PC に最適化されていない」）
// 当てる所は WinningTechniqueAnalysis.css の @media (min-width: 1200px)（.wt-info-section）
import { test, expect } from "../fixtures.js";

const boxes = (page) =>
  page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width };
    };
    const cards = [...document.querySelectorAll(".wt-info-section .info-card")].map((el) => ({
      cls: el.className,
      ...rect(el),
    }));
    return { cards, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });

test.describe("レイアウト: /winning-technique の説明の箱の2列（2026-12-16）", () => {
  test("1200px 以上: 見方｜ポイント、解説記事｜注意事項が横に並ぶ", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/winning-technique?tab=st", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".wt-info-article")).toBeVisible({ timeout: 30000 });
    const { cards, overflow } = await boxes(page);
    expect(cards.length, "箱は4つ").toBe(4);
    const [view, tips, article, notice] = cards;
    expect(Math.abs(view.top - tips.top), "見方とポイントは同じ高さに並ぶ").toBeLessThanOrEqual(1);
    expect(tips.left, "ポイントは見方の右").toBeGreaterThan(view.right - 1);
    expect(Math.abs(article.top - notice.top), "解説記事と注意事項は同じ高さに並ぶ").toBeLessThanOrEqual(1);
    expect(article.top, "2段目は1段目の下").toBeGreaterThanOrEqual(view.bottom - 1);
    expect(overflow, "横スクロールなし").toBeLessThanOrEqual(1);
  });

  test("1200px 以上: 解説記事が無いタブは注意事項が全幅", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/winning-technique?tab=racecard", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".wt-info-notice")).toBeVisible({ timeout: 30000 });
    const { cards } = await boxes(page);
    const notice = cards[cards.length - 1];
    const tips = cards.find((c) => !c.cls.includes("wt-info-notice") && !c.cls.includes("wt-info-article") && c.left > cards[0].left);
    expect(tips, "ポイントは右の列にある").toBeTruthy();
    expect(notice.width, "注意事項は2列分").toBeGreaterThan(cards[0].width * 1.8);
  });

  test("1199px 以下: 説明の箱は1列に積む", async ({ page }) => {
    await page.setViewportSize({ width: 1199, height: 900 });
    await page.goto("/winning-technique?tab=st", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".wt-info-article")).toBeVisible({ timeout: 30000 });
    const { cards } = await boxes(page);
    for (let i = 1; i < cards.length; i += 1) {
      expect(cards[i].top, `${i + 1}つ目は前の箱の下`).toBeGreaterThanOrEqual(cards[i - 1].bottom - 1);
      expect(Math.abs(cards[i].left - cards[0].left), "左端がそろう").toBeLessThanOrEqual(1);
    }
  });
});
