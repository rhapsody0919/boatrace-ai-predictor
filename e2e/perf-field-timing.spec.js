import { test, expect } from "./fixtures.js";

// 実利用者の速さの計測（perf_start_*・perf_lcp_*）。同意の前は何も送らず、同意済み・その場の同意では
// 1回の読み込みで各1件だけ送る。開発サーバーでは initGA が gtag を読み込まないので、同意ありの試験は
// window.gtag を差し替える（ga-pageview.spec.js と同じ）
const stubGtag = (page) =>
  page.addInitScript(() => {
    window.__gaCalls = [];
    window.gtag = (...args) => window.__gaCalls.push(args);
  });

const perfEvents = (page) =>
  page.evaluate(() =>
    (window.__gaCalls ?? [])
      .filter(([cmd, name]) => cmd === "event" && name.startsWith("perf_"))
      .map(([, name, params]) => ({ name, ...params })),
  );

const names = (page) => perfEvents(page).then((v) => v.map((e) => e.name.replace(/_(net|cache|unk)$/, "")));

// LCP を確定させる最初の操作。修飾キーは画面を動かさない
const interact = (page) => page.keyboard.press("Shift");

const hideTab = (page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });

const expectOneEach = async (page, baseURL) => {
  await expect.poll(() => names(page)).toEqual(["perf_start", "perf_lcp"]);
  for (const event of await perfEvents(page)) {
    expect(event.name).toMatch(/^perf_(start|lcp)_(net|cache|unk)$/);
    expect(Number.isInteger(event.value) && event.value > 0).toBe(true);
    // 画面を移った後に送っても、最初に開いたページに付ける
    expect(event.page_location).toBe(`${baseURL}/`);
  }
};

for (const [label, cookieConsent] of [["未回答", null], ["拒否", "rejected"]]) {
  test.describe(`速さの計測: 同意${label}`, () => {
    test.use({ cookieConsent });

    test("gtag を作らず、GA のドメインへ要求を出さない @blog", async ({ page }) => {
      const gaRequests = [];
      page.on("request", (request) => {
        if (/googletagmanager\.com|google-analytics\.com/.test(request.url())) gaRequests.push(request.url());
      });
      await page.goto("/");
      await expect(page.locator("a.blog-preview-btn")).toBeVisible();
      await interact(page);
      await hideTab(page);
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => typeof window.gtag)).toBe("undefined");
      expect(gaRequests).toEqual([]);
    });
  });
}

test.describe("速さの計測: 同意済み", () => {
  test.use({ cookieConsent: "accepted" });
  test.beforeEach(({ page }) => stubGtag(page));

  test("起動の時間と LCP を1件ずつ送り、画面の移動・2回目の操作・隠れた後も増えない @blog", async ({ page, baseURL }) => {
    await page.goto("/");
    await expect.poll(() => names(page)).toEqual(["perf_start"]);
    await page.locator("a.blog-preview-btn").click();
    await expect(page).toHaveURL(/\/blog$/);
    await expectOneEach(page, baseURL);
    await interact(page);
    await hideTab(page);
    await page.waitForTimeout(1500);
    await expectOneEach(page, baseURL);
  });

  test("操作が無いまま画面が隠れたら LCP を送る", async ({ page, baseURL }) => {
    await page.goto("/");
    await expect.poll(() => names(page)).toEqual(["perf_start"]);
    await hideTab(page);
    await expectOneEach(page, baseURL);
  });

  test("読み込みの時に隠れていたタブは送らない", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    });
    await page.goto("/");
    await expect
      .poll(() => page.evaluate(() => window.__gaCalls.some(([, name]) => name === "page_view")))
      .toBe(true);
    await interact(page);
    await page.waitForTimeout(1500);
    expect(await perfEvents(page)).toEqual([]);
  });
});

test.describe("速さの計測: その場で同意", () => {
  test.use({ cookieConsent: null });

  test("同意の前は gtag が無く、同意した時に1件ずつ送る", async ({ page, baseURL }) => {
    await page.goto("/");
    await expect(page.locator(".cookie-consent__accept")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => typeof window.gtag)).toBe("undefined");
    // 本番では同意した時に initGA が gtag を作る。開発サーバーでは作らないので、同意の直前に差し替える
    await page.evaluate(() => {
      window.__gaCalls = [];
      window.gtag = (...args) => window.__gaCalls.push(args);
    });
    // 同意のボタンを押すことが最初の操作（LCP の確定）でもある
    await page.locator(".cookie-consent__accept").click();
    await expectOneEach(page, baseURL);
  });
});
