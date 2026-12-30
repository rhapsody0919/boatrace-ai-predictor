import { test, expect } from "./fixtures.js";

/**
 * 選手ページの節の失敗の表示が、どの節かを名乗ること（2026-12-29）。
 * 共通の「データ取得エラー」だけだと、描画した本文（検索ロボットが読む物）に何が落ちたのか残らない。
 */
const fail = (page, pattern, match = () => true) =>
  page.route(pattern, (route) =>
    match(route.request().url()) ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback(),
  );

const errorWith = (page, text) => page.locator(".racer-profile-page .inline-fetch-error", { hasText: text });

// 期別成績の全期の取得（コース別の列を読む問い合わせ）だけを落とす
test("公式成績の節の失敗は、節の名前を出す", async ({ page }) => {
  await fail(page, "**/rest/v1/racer_period_stats*", (url) => url.includes("c1_entries"));
  await page.goto("/racer/3941");
  await expect(errorWith(page, "公式成績（期別・進入コース別）を読み込めませんでした。")).toBeVisible({ timeout: 30000 });
});

// 全選手を読む問い合わせ（racer_id で絞らない）だけを落とす
test("全国順位の失敗は、節の名前を出す", async ({ page }) => {
  await fail(page, "**/rest/v1/racer_period_stats*", (url) => !url.includes("racer_id=eq."));
  await page.goto("/racer/4320");
  await expect(errorWith(page, "全国順位を読み込めませんでした。")).toBeVisible({ timeout: 30000 });
});

test("比べる基準の失敗は、何の1着率かを出す", async ({ page }) => {
  await fail(page, "**/rest/v1/rpc/get_course_win_rate_baseline*");
  await page.goto("/racer/3941");
  await expect(errorWith(page, "比べる値（同じコースの全選手の1着率）を読み込めませんでした。")).toBeVisible({ timeout: 30000 });
});
