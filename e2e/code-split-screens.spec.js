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
  // 行き止まりにしない: トップへの普通のリンクがある
  await expect(page.getByRole("link", { name: "龍神レーダー トップページへ" })).toHaveAttribute("href", "/");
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
  await expect.poll(() => pageViews(page)).toEqual([`${baseURL}/`, `${baseURL}/winning-technique`]);
});
