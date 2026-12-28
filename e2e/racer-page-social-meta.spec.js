import { test, expect } from "./fixtures.js";
import { readFileSync } from "node:fs";
import { homeSocialProblems, leftPageSocialValues } from "./home-social-meta.js";

const defaultHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const socialSelectors = [
  'meta[property="og:title"]',
  'meta[name="twitter:title"]',
  'meta[property="og:description"]',
  'meta[name="twitter:description"]',
  'meta[property="og:image"]',
  'meta[name="twitter:image"]',
];

// 直近の出走表の行（級の元）。本文は待たずに出て、級は後から description に足される（#5685）
const LATEST = /\/rest\/v1\/race_entries\?select=grade(%2C|,)race_id/;
const LATEST_ROW = [{ grade: "A1", race_id: "2026-12-05-02-01", win_rate: 7, local_win_rate: 6, global_2rate: 50, f_count: 0, motor_number: 14 }];

async function openRacer(page) {
  // 期別の値より後に級が届く順を毎回作る（先に読んだ description が後から変わって落ちた、12/29）
  await page.route(LATEST, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({ json: LATEST_ROW });
  });
  await page.goto("/racer/3941");
  // 期別の値が届くと title・description が差し替わる（BOA-1688）。差し替わった後の値で比べる
  await expect(page).toHaveTitle(/池田浩二.*勝率\d+\.\d{2}/);
  // 級が足されて description が落ち着くのを待ってから読む
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /・A1）/);
}

test("選手の OGP・X カードを title・description・canonical にそろえる", async ({ page }) => {
  await openRacer(page);
  const title = await page.title();
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description).toContain("池田浩二");
  for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
    await expect(page.locator(selector)).toHaveAttribute("content", title);
  }
  for (const selector of ['meta[property="og:description"]', 'meta[name="twitter:description"]']) {
    await expect(page.locator(selector)).toHaveAttribute("content", description);
  }
  const canonical = "https://www.boat-ai.jp/racer/3941";
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", canonical);
  await expect(page.locator('meta[property="og:url"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", canonical);
});

test("トップへ移ると OGP の既定値に戻り、選手の URL を残さない", async ({ page }) => {
  // index.html の静的値（トップが自分の OGP を出す前の姿）を既定値として読む。
  const defaults = await page.evaluate(({ html, selectors }) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return Object.fromEntries(selectors.map((selector) => [selector, doc.querySelector(selector).content]));
  }, { html: defaultHtml, selectors: socialSelectors });
  await openRacer(page);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", await page.title());
  // ページを再読込せず React Router で遷移して、フックの後片付けを確かめる。
  const leftValues = await leftPageSocialValues(page);
  await page.locator('.racer-profile-breadcrumb a[href="/"]').click();
  await expect(page).toHaveURL("/");
  await expect
    .poll(() => homeSocialProblems(page, defaults, "/racer/3941", leftValues))
    .toEqual([]);
});
