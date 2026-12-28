import { test, expect } from "./fixtures.js";

// 大きくて検索の入口でない画面は塊に分ける。塊が取れない時（配備で古い塊が消えた等）は1回だけ読み直し、
// 失敗の画面を出して止まる。塊の URL は dev では /src/pages/<名>.jsx、build では /assets/<名>-<hash>.js
const CHUNK = /\/pages\/WinningTechniqueAnalysis\.jsx|\/assets\/WinningTechniqueAnalysis-[^/]*\.js/;

test.use({ cookieConsent: "accepted" });
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    window.__gaCalls = [];
    window.gtag = (...args) => window.__gaCalls.push(args);
  }),
);
const pageViews = (page) =>
  page.evaluate(() =>
    window.__gaCalls.filter(([cmd, name]) => cmd === "event" && name === "page_view").map(([, , p]) => p.page_location),
  );

test("塊が取れない時は1回だけ読み直して失敗の画面を出し、page_view は送らない", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.route(CHUNK, (route) => route.abort());
  await page.goto("/winning-technique");
  await expect(page.locator(".data-fetch-error")).toBeVisible();
  // 行き止まりにしない: ヘッダが残る
  await expect(page.locator(".chunk-error-page .data-fetch-error")).toBeVisible();
  // 失敗の画面では待ちの線の印が残らない
  await expect(page.locator("html[data-chunk-loading]")).toHaveCount(0);
  await expect(page.locator("header")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(loads).toBe(2);
  expect(await pageViews(page)).toEqual([]);
});

test("塊の画面へ移る間は前の画面が残り、page_view は画面が出てから1件", async ({ page, baseURL }) => {
  await page.route(CHUNK, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.fallback();
  });
  await page.goto("/");
  await expect.poll(() => pageViews(page)).toEqual([`${baseURL}/`]);
  const title = page.locator("#root h2").first();
  const before = await title.textContent();
  await page.getByRole("link", { name: "📊 データ分析ツール" }).click();
  await page.waitForTimeout(1000);
  await expect(title).toHaveText(before);
  expect(await pageViews(page)).toHaveLength(1);
  const mark = page.locator("html[data-chunk-loading]");
  await expect(mark).toHaveCount(1); // 押して1秒後は上端の線の印が付いている
  await expect.poll(() => pageViews(page)).toEqual([`${baseURL}/`, `${baseURL}/winning-technique`]);
  await expect(mark).toHaveCount(0);
});

test("失敗の画面からヘッダで別の画面へ移ると、失敗の箱が消える", async ({ page }) => {
  await page.route(CHUNK, (route) => route.abort());
  await page.goto("/winning-technique");
  await expect(page.locator(".data-fetch-error")).toBeVisible();
  await page.getByRole("button", { name: "龍神レーダー トップページへ" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".data-fetch-error")).toHaveCount(0);
  await expect(page.locator("#root h2").first()).toBeVisible();
});

test("オフラインで分けた画面へ移ると、読み直さずに失敗の画面を出す", async ({ page, context }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.route(CHUNK, (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#root h2").first()).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("link", { name: "📊 データ分析ツール" }).click();
  await expect(page.locator(".data-fetch-error")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(loads).toBe(1);
});

test("分けた画面を直に開くと、塊が届くまでヘッダが出る", async ({ page }) => {
  await page.route(CHUNK, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.fallback();
  });
  await page.goto("/winning-technique", { waitUntil: "commit" });
  await expect(page.locator("#root header")).toBeVisible({ timeout: 2500 });
});
