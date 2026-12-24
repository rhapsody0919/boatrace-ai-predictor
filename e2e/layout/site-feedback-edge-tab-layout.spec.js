// 768px 以下の「ご意見」のボタンは右端の細い縦の札（幅 24px 以下・右端にそろう・高さ 44px 以上）で、本文の右端の字を広く隠さない
// （横長の約120px のボタンが /ai-prediction 等の本文に重なって読めなかった、オーナー 2026-12-24）。下部ナビのあるレース詳細は丸いアイコンのまま（site-feedback-placement.spec.js が見る）
import { test, expect } from "../fixtures.js";
import { button } from "../site-feedback-helpers.js";
import { viewportSkipReason } from "../viewport-skip.js";

test.describe.configure({ timeout: 120_000 });

for (const path of ["/about", "/ai-prediction"]) {
  test(`${path}: スマホ・タブレットの幅では右端の細い縦の札`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 768, viewportSkipReason("768px 以下の形を見る"));
    await page.goto(path);
    await expect(button(page)).toBeVisible({ timeout: 30000 });
    await expect.poll(async () => (await button(page).boundingBox())?.width).toBeLessThanOrEqual(24);
    const box = await button(page).boundingBox();
    expect(box.x + box.width, "右端にそろう").toBeGreaterThanOrEqual(page.viewportSize().width - 0.5);
    expect(box.height, "押せる高さ").toBeGreaterThanOrEqual(44);
  });
}

// いちばん下まで読んだときに、最後の段落・断り（20歳以上・結果を保証しない）やフッターの字にボタンが被らない
// /blog の組だけ軽い組（--grep @blog）にも入れる。印は配列の側で持つ（試験の本体に記事の道を書くと全組が記事扱いになる）
const BOTTOM_PAGES = [...["/", "/today", "/ai-prediction", "/profile", "/about", "/grandprix", "/races", "/winning-technique"].map((p) => [p, ""]), ["/blog", " @blog"]];
for (const [path, tag] of BOTTOM_PAGES) {
  test(`${path}: いちばん下で本文とフッターの字に重ならない${tag}`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 768, viewportSkipReason("768px 以下の形を見る"));
    await page.goto(path);
    await expect(button(page)).toBeAttached({ timeout: 30000 });
    await page.waitForTimeout(4000);
    await expect
      .poll(async () => {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(600);
        return page.evaluate(() => {
          const btn = document.querySelector(".site-fb-btn");
          if (getComputedStyle(btn).visibility === "hidden" || getComputedStyle(btn).display === "none") return [];
          const b = btn.getBoundingClientRect();
          const hits = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let t = walker.nextNode(); t; t = walker.nextNode()) {
            const el = t.parentElement;
            if (!t.textContent.trim() || el.closest(".site-fb") || !el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) continue;
            const range = document.createRange();
            range.selectNodeContents(t);
            for (const r of range.getClientRects())
              if (r.width > 1 && r.left < b.right && r.right > b.left + 1 && r.top < b.bottom && r.bottom > b.top + 1)
                hits.push(t.textContent.trim().slice(0, 20));
          }
          return hits;
        });
      }, { timeout: 30000 })
      .toEqual([]);
  });
}
