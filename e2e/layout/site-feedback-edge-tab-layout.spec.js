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
