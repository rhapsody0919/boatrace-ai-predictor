import { test, expect } from "./fixtures.js";

/**
 * 画面を移ったとき、ページの頭に戻る（ルート共通の ScrollToTop）。
 *   - フッターのリンクで別ページへ入ったら scrollY が頭
 *   - ブラウザの戻る（POP）は位置を戻す既定の動きのまま（頭へ飛ばさない）
 */

test.setTimeout(150000);

test("下までスクロールして フッターのリンクで別ページへ入ると頭に戻り、戻るで元の位置に近づく", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator(".site-footer-links a").first().waitFor({ state: "attached", timeout: 20000 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  const before = await page.evaluate(() => window.scrollY);
  await page.locator(".site-footer-links a").first().click();
  await expect(page).not.toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 10000 }).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  // POP は頭へ強制しない（ブラウザの復元）。0 に固定されないこと
  await expect
    .poll(() => page.evaluate(() => window.scrollY), { timeout: 10000 })
    .toBeGreaterThan(0);
  expect(before).toBeGreaterThan(300);
});
