import { test, expect } from "./fixtures.js";

// 数字でない選手の番号（/racer/abc）で DB に問い合わせない（Supabase のログで race_entries の
// racer_id=eq.abc の 400 が1日約90回出ていた、2026-12-20）。画面は「該当なし」のまま
test("数字でない選手の番号では racer_id を DB に問い合わせない", async ({ page }) => {
  const bad = [];
  page.on("request", (req) => {
    const url = decodeURIComponent(req.url());
    if (/racer_id=(eq|in)\.\(?[^&]*abc/.test(url) || /p_racer_id/.test(req.postData() ?? "") && /"abc"/.test(req.postData() ?? "")) {
      bad.push(url);
    }
  });
  await page.goto("/racer/abc");
  await expect(page.locator(".racer-profile-card-empty")).toBeVisible();
  // 遅れて走る取得（成績・今日の出走・期の途中の値）を待つ
  await page.waitForLoadState("networkidle");
  expect(bad).toEqual([]);
});
