import { test, expect } from "./fixtures.js";

/**
 * 塊に分けた画面: 直に開くと本体より先に塊を頼み、塊が 404 の時は1回だけ読み直して失敗の画面を出す
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
});

test("直に開いた画面は、塊の先読みが入り、中身が出る", async ({ page }) => {
  await page.goto("/faq");
  await expect(page.getByRole("heading", { name: /よくある質問/ }).first()).toBeVisible({ timeout: 15000 });
  const hrefs = await page.evaluate(() =>
    [...document.querySelectorAll('link[rel="modulepreload"]')].map((l) => l.getAttribute("href")),
  );
  expect(hrefs.some((href) => /\/assets\/FAQ-/.test(href))).toBe(true);
});

test("塊が 404 の時は、1回だけ読み直して失敗の画面を出す", async ({ page }) => {
  let documents = 0;
  page.on("request", (r) => r.isNavigationRequest() && documents++);
  await page.route("**/assets/FAQ-*.js", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/faq");
  await expect(page.locator(".data-fetch-error").first()).toBeVisible({ timeout: 15000 });
  expect(documents).toBe(2);
});
