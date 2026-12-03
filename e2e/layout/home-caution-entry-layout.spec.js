// トップの注意度の一覧への入口（日和の比較 2026-12-03）。/today#in-caution へ行くリンクが、締切が近いレースの直下・近道の行より上にあり、
// どの幅でも横にはみ出さず文字が枠に収まり、375px では最初の画面（812px）の中に頭が出ること
import { test, expect } from "../fixtures.js";

test("トップの注意度の一覧への入口: 行き先・置き場・はみ出し", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const entry = page.getByRole("link", { name: /崩れやすい.*堅め.*今日のレース一覧/ });
  await expect(entry).toBeVisible({ timeout: 20000 });
  await expect(entry).toHaveAttribute("href", "/today#in-caution");
  // 締切の一覧が出てから位置を測る（出る前は入口がページの頭にある）
  await expect(page.locator(".upcoming-deadline")).toBeVisible({ timeout: 20000 });
  const m = await entry.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const shortcuts = document.querySelector(".daily-shortcuts");
    const upcoming = document.querySelector(".upcoming-deadline");
    return {
      top: r.top + window.scrollY,
      right: r.right,
      overflow: [el, ...el.children].some((c) => c.scrollWidth > c.clientWidth + 1),
      afterUpcoming: Boolean(upcoming.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
      beforeShortcuts: shortcuts ? Boolean(el.compareDocumentPosition(shortcuts) & Node.DOCUMENT_POSITION_FOLLOWING) : null,
    };
  });
  const width = page.viewportSize().width;
  expect(m.right).toBeLessThanOrEqual(width);
  expect(m.overflow, "文字が枠からはみ出さない").toBe(false);
  expect(m.afterUpcoming, "締切が近いレースの後").toBe(true);
  expect(m.beforeShortcuts, "近道の行の前").toBe(true);
  if (width <= 375) expect(m.top, "375px で最初の画面に頭が出る").toBeLessThan(812 - 40);
});

test("入口を押すと /today の注意度の欄に着く", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const entry = page.getByRole("link", { name: /崩れやすい.*堅め.*今日のレース一覧/ });
  await expect(entry).toBeVisible({ timeout: 20000 });
  await entry.click();
  await expect(page).toHaveURL(/\/today#in-caution$/);
});

test("英語のトップには出さない（行き先の /today が ja 専用）", async ({ page }) => {
  await page.goto("/en", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".upcoming-deadline, .venue-grid").first()).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".home-caution-entry")).toHaveCount(0);
});
