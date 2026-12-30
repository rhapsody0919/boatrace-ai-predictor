// 訳を待つ間に言語を選び直す・訳が取れない時の一言と再試行
import { test, expect } from "./fixtures.js";

// dev は /src/locales/<lng>/common.json、build は /assets/common-<hash>.js（言語は名から分からないので順で見る）
const BUNDLE = /\/locales\/(en|ko)\/common\.json|\/assets\/common-[^/]*\.js/;
const choose = async (page, name) => {
  if (!(await page.locator(".language-switcher-trigger").isVisible())) await page.locator(".menu-btn").click();
  await page.locator(".language-switcher-trigger").click();
  await page.getByRole("menuitemradio", { name }).click();
};
const holdFirst = async (page) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let count = 0;
  await page.route(BUNDLE, async (route) => {
    if (count++ === 0) await gate;
    await route.fallback();
  });
  return () => release();
};

for (const [second, url, lang] of [["한국어", /\/ko\/$/, "ko"], ["日本語", /\/$/, "ja"]]) {
  test(`English の訳を待つ間に ${second} を選び直すと、後の選びが残る`, async ({ page }) => {
    const release = await holdFirst(page);
    await page.goto("/");
    await expect(page.locator("#root h1").first()).toBeVisible();
    await choose(page, "English");
    await choose(page, second);
    if (lang !== "ja") await expect(page).toHaveURL(url);
    release();
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(url);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
  });
}

test("訳が取れない時は選んだ言語の一言を出し、再試行でその言語になる", async ({ page }) => {
  let blocked = true;
  await page.route(BUNDLE, (route) => (blocked ? route.abort() : route.fallback()));
  let loads = 0;
  page.on("load", () => loads++);
  await page.goto("/");
  await expect(page.locator("#root h1").first()).toBeVisible();
  await choose(page, "English");
  // 1回目の失敗は自動の読み直し。その後にもう一度選ぶと一言が出る
  await expect.poll(() => loads).toBe(2);
  await expect(page.locator("#root h1").first()).toBeVisible();
  await choose(page, "English");
  const notice = page.locator(".locale-load-error");
  await expect(notice).toContainText("Couldn't load English.");
  blocked = false;
  await notice.getByRole("button", { name: "Retry" }).click();
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(notice).toHaveCount(0);
});

test("/en/ を直に開いて訳が取れない時も一言を出す", async ({ page }) => {
  await page.route(BUNDLE, (route) => route.abort());
  await page.goto("/en/");
  await expect(page.locator(".locale-load-error")).toContainText("Couldn't load English.", { timeout: 20000 });
});
