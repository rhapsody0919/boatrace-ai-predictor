import { test, expect } from "./fixtures.js";

// /races は日付ごとのレース結果の一覧なので、見出しとパンくずを「過去のレース結果」と呼ぶ（メニューの名前と同じ。
// 導線の点検 2026-12-01、オーナーの決め・wording-editor）。以前は「過去の予想」で、押した名前と着いた画面の名前が違った
test("/races と /races/日付の見出し・パンくずが「過去のレース結果」で、「過去の予想」が無い", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/races", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-history-page h1")).toHaveText("📅 過去のレース結果");
  const crumb = page.getByRole("navigation", { name: /パンくず|breadcrumb/i });
  await expect(crumb).toContainText("過去のレース結果");

  await page.goto("/races/2026-10-16", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("navigation", { name: /パンくず|breadcrumb/i })).toContainText("過去のレース結果", {
    timeout: 30000,
  });
  await expect(page.locator("body")).not.toContainText("過去の予想");
});
