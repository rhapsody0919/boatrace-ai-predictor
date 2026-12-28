import { test, expect } from "./fixtures.js";

/**
 * 選手ページの取得の一部が落ちたときの画面（2026-12-28）。
 * ニュースか最新の出走だけの失敗では、名前と成績を出し、落ちた所は失敗の表示と取り直しにする。
 * 失敗の間は noindex にしない。プロフィールの失敗は今まで通り画面全体の失敗。
 *
 * 級の取得は race_entries の select=grade,race_id（ほかの race_entries の読みは止めない）
 */
const NEWS = "**/rest/v1/racer_news*";
const LATEST = /\/rest\/v1\/race_entries\?select=grade(%2C|,)race_id/;

// 差し替えは外さずに旗を倒す（page.unroute を使わない。e2e/fixtures.js）
async function failWhile(page, url) {
  const state = { failing: true };
  await page.route(url, (route) => (state.failing ? route.abort() : route.fallback()));
  return state;
}

// 級もニュースも無い返り（ニュースの無い、A1 でない選手）にする。失敗の guard が無ければ noindex になる条件
const empty = (page, url) =>
  page.route(url, (route) => route.fulfill({ contentType: "application/json", body: "[]" }));

async function expectBodyShown(page) {
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
  await expect(page.locator(".racer-performance-stats h2").first()).toHaveText("池田浩二の成績・調子");
  await expect(page.locator(".racer-profile-error")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
}

test("ニュースだけが落ちても名前と成績を出し、ニュースの所は失敗の表示と取り直しにする", async ({ page }) => {
  await empty(page, LATEST);
  const news = await failWhile(page, NEWS);
  await page.goto("/racer/3941");
  await expectBodyShown(page);
  const error = page.locator("#racer-news .inline-fetch-error");
  await expect(error).toContainText("ニュースを読み込めませんでした");
  news.failing = false;
  await error.getByRole("button").click();
  await expect(error).toHaveCount(0);
});

test("最新の出走だけが落ちても名前と成績を出し、級は失敗の表示と取り直しにする", async ({ page }) => {
  await empty(page, NEWS);
  const latest = await failWhile(page, LATEST);
  await page.goto("/racer/3941");
  await expectBodyShown(page);
  const error = page.locator(".inline-fetch-error", { hasText: "最新の級を読み込めませんでした" });
  await expect(error).toBeVisible();
  await expect(page.locator(".racer-profile-header-grade")).toHaveCount(0);
  latest.failing = false;
  await error.getByRole("button").click();
  await expect(page.locator(".racer-profile-header-grade")).toHaveText("A1");
  await expect(error).toHaveCount(0);
});

test("プロフィールが落ちたときは画面全体の失敗のまま", async ({ page }) => {
  await failWhile(page, "**/rest/v1/racer_profiles*");
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-error")).toContainText("登録番号3941");
  await expect(page.locator(".racer-performance-stats")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
});
