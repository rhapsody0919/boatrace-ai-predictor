import { test, expect } from "./fixtures.js";

// ja 以外の訳は使う時に取る。取る前に lang だけ切り替わる・ja の字が先に出る、を防ぐ。
// 訳の塊は dev では /src/locales/en/common.json、build では /assets/common-<hash>.js
const EN_BUNDLE = /\/locales\/en\/common\.json|\/assets\/common-[^/]*\.js/;
const h1 = (page) => page.locator("#root h1").first();

// 言語の切り替えは ☰ のメニューの中にある
const chooseEnglish = async (page) => {
  await page.getByRole("button", { name: "その他のメニュー" }).click();
  await page.locator(".language-switcher-trigger").click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
};

// 画面に一度でも出た見出しの文を全部集める
const recordHeadings = (page) =>
  page.addInitScript(() => {
    window.__headings = [];
    new MutationObserver(() => {
      for (const node of document.querySelectorAll("#root h1, #root h2")) {
        const text = node.textContent;
        if (text && !window.__headings.includes(text)) window.__headings.push(text);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });

test("/en/ は訳の取得が2秒遅れても、ja の見出しが一度も出ない", async ({ page }) => {
  await recordHeadings(page);
  await page.route(EN_BUNDLE, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.fallback();
  });
  await page.goto("/en/");
  await expect(h1(page)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const headings = await page.evaluate(() => window.__headings);
  expect(headings.length).toBeGreaterThan(0);
  expect(headings.filter((text) => /[ぁ-んァ-ヶ]/.test(text))).toEqual([]);
});

test("/ から English に切り替えると、訳を取ってから URL と lang が変わる", async ({ page }) => {
  await page.goto("/");
  await expect(h1(page)).toBeVisible();
  const ja = await h1(page).textContent();
  await chooseEnglish(page);
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(h1(page)).not.toHaveText(ja);
  await expect(page.locator("body")).not.toContainText("{{");
});

test("訳が取れない時は言語を変えず、読み直しは1回だけ", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.route(EN_BUNDLE, (route) => route.abort());
  await page.goto("/");
  await expect(h1(page)).toBeVisible();
  const ja = await h1(page).textContent();
  await chooseEnglish(page);
  await expect.poll(() => loads).toBe(2);
  await expect(h1(page)).toHaveText(ja);
  await chooseEnglish(page);
  await page.waitForTimeout(1500);
  expect(loads).toBe(2);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  expect(await page.evaluate(() => localStorage.getItem("boatai-language"))).not.toBe("en");
});

test("保存の言語が en で / を開くと、訳を取ってから /en/ へ移る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "en"));
  await page.goto("/");
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(h1(page)).not.toHaveText(/[ぁ-んァ-ヶ]/);
});

test("/en/ を直に開くと、本体が届くより先に訳の塊を1本だけ先読みする（ja では足さない）", async ({ page }) => {
  expect(process.env.E2E_SERVE, "head の script は build の束にだけ入る（E2E_SERVE=preview で回す）").toBe("preview");
  let asked;
  const locale = new Promise((resolve) => (asked = resolve));
  await page.route(/\/assets\/common-[^/]*\.js/, (route) => {
    asked();
    return route.fallback();
  });
  // 本体は訳が頼まれるまで渡さない。先読みが無ければ訳は本体が動くまで頼まれず、ここで止まる
  await page.route(/\/assets\/main-[^/]*\.js/, async (route) => {
    await locale;
    await route.fallback();
  });
  const preloads = page.locator('head link[rel="modulepreload"][href*="/assets/common-"]');
  await page.goto("/en/");
  await expect(h1(page)).toBeVisible();
  await expect(preloads).toHaveCount(1);
});

test("ja のページには訳の先読みを足さない", async ({ page }) => {
  await page.goto("/");
  await expect(h1(page)).toBeVisible();
  await expect(page.locator('head link[href*="/assets/common-"]')).toHaveCount(0);
});

test("訳の先読みと本文の解析は、CSS を待たない", async ({ page }) => {
  expect(process.env.E2E_SERVE, "head の script は build の束にだけ入る（E2E_SERVE=preview で回す）").toBe("preview");
  let asked;
  const locale = new Promise((resolve) => (asked = resolve));
  await page.route(/\/assets\/common-[^/]*\.js/, (route) => {
    asked();
    return route.fallback();
  });
  // CSS は訳が頼まれるまで渡さない。script が CSS を待つ並びだと、ここで止まる
  let releaseCss;
  const css = new Promise((resolve) => (releaseCss = resolve));
  await page.route(/\/assets\/main-[^/]*\.css/, async (route) => {
    await css;
    await route.fallback();
  });
  await page.goto("/en/", { waitUntil: "commit" });
  await locale;
  await expect(page.locator("#root")).toBeAttached();
  releaseCss();
  await expect(h1(page)).toBeVisible();
});
