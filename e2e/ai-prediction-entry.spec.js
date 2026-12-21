import { test, expect } from "./fixtures.js";

// /ai-prediction の入口（spec §7、docs/design/ai-prediction-page/spec.md）。トップの「AI予想の仕組みと成績」を押すと
// ページへ移り、GA4 の ai_page_entry_click が link_source=top で1回だけ送られる。ja だけ（en には出ない）
test.describe("AI予想の仕組みと成績への入口（トップ）", () => {
  test("375px: リンクを押すと /ai-prediction へ移り、ai_page_entry_click が1回送られる", async ({ page }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const link = page.locator(".home-ai-intro").getByRole("link", { name: "AI予想の仕組みと成績" });
    await expect(link).toBeVisible({ timeout: 30000 });
    await link.click();
    await expect(page).toHaveURL(/\/ai-prediction$/);
    await expect(page.getByRole("heading", { level: 1, name: "AI予想の仕組みと成績" })).toBeVisible();
    const events = await page.evaluate(() =>
      window.__events.filter((e) => e[0] === "event" && e[1] === "ai_page_entry_click").map((e) => e[2]),
    );
    expect(events).toEqual([{ link_source: "top" }]);
  });

  test("en のトップには出ない（ja 専用のページ）", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator(".home-ai-intro")).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.home-ai-intro a[href$="/ai-prediction"]')).toHaveCount(0);
  });
});

// フッター: サイト全体の入口。ja だけで、en・ko・zh-TW には出さない
test.describe("AI予想の仕組みと成績への入口（フッター）", () => {
  test("ja のフッターから /ai-prediction へ移り、link_source=footer が送られる", async ({ page }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await page.goto("/");
    const link = page.locator(".site-footer-links").getByRole("link", { name: "AI予想の仕組みと成績" });
    await expect(link).toBeVisible({ timeout: 30000 });
    await link.click();
    await expect(page).toHaveURL(/\/ai-prediction$/);
    const events = await page.evaluate(() =>
      window.__events.filter((e) => e[0] === "event" && e[1] === "ai_page_entry_click").map((e) => e[2]),
    );
    expect(events).toEqual([{ link_source: "footer" }]);
  });

  for (const lang of ["en", "ko", "zh-TW"]) {
    test(`${lang} のフッターには出ない`, async ({ page }) => {
      await page.goto(`/${lang}`);
      await expect(page.locator(".site-footer-links")).toBeVisible({ timeout: 30000 });
      await expect(page.locator('.site-footer-links a[href$="/ai-prediction"]')).toHaveCount(0);
    });
  }
});
