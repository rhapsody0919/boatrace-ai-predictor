// build の時に本文を入れた記事（docs/adr/0125）:
//   - 直に開くと、その場の DOM を作り直さずに引き継ぐ（hydrate の食い違いが0、title・description・canonical は1本ずつ）
//   - 画面の中で移ると、移った先の head になる
//   - 本文・図・描画の塊のどれかが取れない時は、静的な本文を残す
//   - 記事の HTML が別のパスに返った時は hydrate せず、今の URL の画面を描き直す
// build の出力はまだ記事を持たないので、ここで本物の SSR の束を作り、配られている外枠に入れて返す
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { prerenderArticles } from "../scripts/aiSnapshots/prerenderArticles.js";

const PLAIN = "racer-grade-win-rate-gap";
const chartSource = (id) => readFileSync(`public/blog/${id}.md`, "utf8").match(/<ryujin-chart src="([^"]+)"/)?.[1];
const CHART = "venue-course1-win-rate-ranking";
const pages = new Map();

test.beforeAll(async ({ baseURL }, testInfo) => {
  testInfo.setTimeout(180000);
  process.env.VITE_SUPABASE_URL ||= "http://127.0.0.1:1";
  process.env.VITE_SUPABASE_ANON_KEY ||= "dummy";
  const template = await (await fetch(new URL("/", baseURL))).text();
  await prerenderArticles({
    value: `${PLAIN},${CHART}`,
    template,
    ssrDir: `dist-ssr/e2e-prerender-${testInfo.workerIndex}`,
    savePage: async (_dist, id, page) => pages.set(id, page),
  });
});

/** 静的な本文を返し、JS の前の本文の要素に印を付ける。画面の例外と hydrate の食い違いを集める */
async function openPrerendered(page, id) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.querySelector(".blog-post-content")?.setAttribute("data-from-server", "1");
    });
  });
  await page.route(`**/blog/${id}/`, (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: pages.get(id) }));
  await page.goto(`/blog/${id}/`, { waitUntil: "domcontentloaded" });
  return errors;
}

const headCounts = (page) =>
  page.evaluate(() => ({
    title: document.head.querySelectorAll("title").length,
    description: document.head.querySelectorAll('meta[name="description"]').length,
    canonical: [...document.head.querySelectorAll('link[rel="canonical"]')].map((el) => el.getAttribute("href")),
  }));

for (const arm of ["on", "off"]) {
  test(`本文を作り直さずに引き継ぎ、移った先の head になる（my_arm=${arm}） @blog`, async ({ page }) => {
    await page.addInitScript((a) => localStorage.setItem("boatai-user:my-arm", JSON.stringify({ v: 1, arm: a })), arm);
    const errors = await openPrerendered(page, PLAIN);
    // 意見の箱は hydrate の後にだけ出る
    await expect(page.locator(".site-fb")).toHaveCount(1, { timeout: 30000 });
    await expect(page.locator(".blog-post-content")).toHaveAttribute("data-from-server", "1");
    await expect(page.locator("a.nav-btn-my")).toHaveCount(arm === "on" ? 1 : 0);
    expect(await headCounts(page)).toEqual({ title: 1, description: 1, canonical: [`https://www.boat-ai.jp/blog/${PLAIN}`] });
    expect(errors.filter((text) => /hydrat|Minified React error/i.test(text))).toEqual([]);

    const articleTitle = await page.title();
    await page.locator('a[href="/blog"]').first().click();
    await expect(page).toHaveURL(/\/blog$/);
    await expect.poll(() => page.title()).not.toBe(articleTitle);
    await expect.poll(() => headCounts(page)).toEqual({ title: 1, description: 1, canonical: ["https://www.boat-ai.jp/blog"] });
  });
}

const chartPath = chartSource(CHART);
const FAILURES = [
  ["本文の Markdown", PLAIN, `**/blog/${PLAIN}.md`],
  ["図の JSON", CHART, `**${chartPath}`],
  ["本文の描画の塊", PLAIN, "**/*ArticleBody*"],
];
for (const [label, id, pattern] of FAILURES) {
  test(`${label}が取れない時は静的な本文を残す @blog`, async ({ page }) => {
    let blocked = 0;
    await page.route(pattern, (route) => {
      blocked += 1;
      return route.abort();
    });
    const errors = await openPrerendered(page, id);
    await expect.poll(() => errors.some((text) => text.includes("静的な本文のまま出す")), { timeout: 30000 }).toBe(true);
    expect(blocked).toBeGreaterThan(0);
    await expect(page.locator(".blog-post-content")).toHaveAttribute("data-from-server", "1");
    await expect(page.locator(".blog-post-content h2").first()).toBeVisible();
    await expect(page.locator(".site-fb")).toHaveCount(0);
  });
}

// rewrite 等で、PLAIN の HTML が別のパスに返った場合
for (const [label, path] of [
  ["別の記事", `/blog/${CHART}`],
  ["記事でないページ", "/faq"],
]) {
  test(`記事の HTML が${label}のパスに返った時は、hydrate せず今の URL の画面を描く @blog`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.querySelector(".blog-post-content")?.setAttribute("data-from-server", "1");
      });
    });
    await page.route(`**${path}`, (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: pages.get(PLAIN) }));
    await page.goto(path);
    await expect(page.locator(".site-fb")).toHaveCount(1, { timeout: 30000 });
    await expect(page.locator("[data-from-server]")).toHaveCount(0);
    await expect
      .poll(() => headCounts(page))
      .toEqual({ title: 1, description: 1, canonical: [`https://www.boat-ai.jp${path}`] });
    await expect(page.locator('meta[property="og:url"]')).toHaveCount(path === "/faq" ? 0 : 1);
    expect(errors).toEqual([]);
  });
}
