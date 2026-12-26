import { test, expect } from "./fixtures.js";

// 訳の {{recordSince}}: 当サイトの走から出す集計（730日の窓）の初日を値から出す（「2025年12月以降」の直書きをやめる、オーナー 2026-11-25）。
// 録画の時刻では窓より記録の始まり（2025-12-03）が遅い。差し込みが抜けると日付が空になるので文ごと照らす
test("枠別情報の6艇の直近の着順の説明に、記録の初日が値で出る", async ({ page }) => {
  await page.goto("/race/2026-09-26-09-05");
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  await expect(
    page.getByText("各艇が今日の枠と同じコースで走った直近の着順（2025/12/3以降）"),
  ).toBeVisible({ timeout: 30000 });
});
