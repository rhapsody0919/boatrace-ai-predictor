import { test, expect } from "./fixtures.js";

// 記事の本文の描画は塊にしてある（ADR-0123 の追記）。塊が取れなくても題と本文は残る
const CHUNK = /\/assets\/ArticleBody-[^/]*\.js$/;
const PATH = "/blog/suminoe-water-wind-guide";
const plain = (page) => page.locator(".blog-post-content [data-article-plain]");
const notFound = (page) => page.route(CHUNK, (route) => route.fulfill({ status: 404, body: "not found" }));

const countLoads = (page) => {
  const state = { loads: 0 };
  page.on("load", () => state.loads++);
  return state;
};

test.beforeEach(() => {
  expect(process.env.E2E_SERVE, "塊の名は build の束の物（E2E_SERVE=preview で回す）").toBe("preview");
});

test("直に開いた記事は、塊が 404 でも題・canonical・本文が出て、読み直さない @blog", async ({ page }) => {
  const state = countLoads(page);
  await notFound(page);
  await page.goto(PATH);
  await expect(plain(page).locator("h2").first()).toBeVisible();
  await expect(page.locator("#root h1").first()).toBeVisible();
  await expect(page.locator('link[rel="canonical"]').last()).toHaveAttribute("href", `https://www.boat-ai.jp${PATH}`);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expect(plain(page)).not.toContainText("<ryujin-chart");
  await page.waitForTimeout(1500);
  expect(state.loads).toBe(1);
});

test("一覧から移って塊が 404 の時は、1回だけ読み直して本文を素の文字で出す @blog", async ({ page }) => {
  const state = countLoads(page);
  await notFound(page);
  await page.goto("/blog");
  await page.locator('#root a[href^="/blog/"]').first().click();
  await expect.poll(() => state.loads).toBe(2);
  await expect(plain(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(state.loads).toBe(2);
});

test("直に開いた記事は、本体が届くより先に描画の塊を頼み、整えた本文を出す @blog", async ({ page }) => {
  let asked;
  const chunk = new Promise((resolve) => (asked = resolve));
  await page.route(CHUNK, (route) => {
    asked();
    return route.fallback();
  });
  // 本体は塊が頼まれるまで渡さない。先読みが無ければ、ここで止まる
  await page.route(/\/assets\/main-[^/]*\.js$/, async (route) => {
    await chunk;
    await route.fallback();
  });
  await page.goto(PATH);
  await expect(page.locator(".blog-post-content table").first()).toBeVisible();
  await expect(plain(page)).toHaveCount(0);
});
