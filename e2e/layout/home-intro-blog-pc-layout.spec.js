// トップの「龍神レーダーのボートレースAI予想」節とブログ節が、PC（1200px 以上）で細い1列に寄らず、幅を使うこと（オーナー 2026-12-15）。
// 前は文が720px・札と見出しが880px の列で、1920px の画面の左右が大きく空いていた。1199px 以下は1列のまま。幅は layout-* の project ごと
import { test, expect } from "../fixtures.js";
import { gotoAndSettle } from "./helpers.js";

test("トップの AI 予想の節とブログ節が、PC で広い列に割り付けられ、1199px 以下では1列のまま @blog", async ({
  page,
}) => {
  await gotoAndSettle(page, "/");
  const m = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, width: r.width };
    };
    return {
      lead: box(".home-ai-intro > p"),
      facts: box(".home-ai-intro__facts"),
      tools: box(".home-ai-intro__tools"),
      steps: box(".home-ai-intro__steps"),
      faq: box(".home-ai-intro__faq"),
      blogGrid: box(".blog-preview-grid"),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(m.lead, "説明の段落").not.toBeNull();
  expect(m.facts, "出どころ・成績の行").not.toBeNull();
  expect(m.overflow, "ページの横のはみ出し").toBeLessThanOrEqual(1);

  if (page.viewportSize().width >= 1200) {
    // 説明（左）と出どころ・成績（右）が横に並ぶ
    expect(m.facts.left).toBeGreaterThanOrEqual(m.lead.right);
    // 札2枚は全幅（1000px 超）で、手順はその下に置く
    expect(m.tools.width).toBeGreaterThan(1000);
    expect(m.steps.top).toBeGreaterThan(m.tools.top);
    // よくある質問の列が880px を超える幅を使う
    expect(m.faq.width).toBeGreaterThan(1000);
    // ブログのカード行が1130px を超える幅を使う（広い画面で）
    if (page.viewportSize().width >= 1440) {
      expect(m.blogGrid.width).toBeGreaterThan(1200);
    }
  } else {
    // 1199px 以下は説明の下に出どころ・成績が来る（1列）
    expect(m.facts.top).toBeGreaterThan(m.lead.top);
    expect(m.facts.left).toBeLessThan(m.lead.right);
  }
});
