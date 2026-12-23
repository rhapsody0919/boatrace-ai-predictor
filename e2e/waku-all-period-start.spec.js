import { test, expect } from "./fixtures.js";

// 枠別情報の全期間の行に、集計した期間の初日を値から添える（docs/design/period-units/spec.md §5 の5。直書きの「2025年12月以降」をやめる）。
// 全期間は取得の窓（見た日の730日前）と当サイトの記録の始まり（2025-12-03）の遅い方から。録画の時刻では記録の始まりが遅いので
// 「25/12/3〜」と「当サイトの記録から」の2行。期をまたぐので年を付ける
const RACE = "/race/2026-09-26-09-05";

test("全期間の行に初日と「当サイトの記録から」が出る", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const rows = page.locator(".rwit-today-row:not(.rwit-today-row-recent3)");
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  const all = rows.nth(2);
  await expect(all.locator(".rwit-today-label-name")).toHaveText("全期間");
  await expect(all.locator(".rwit-today-label-range")).toHaveText([
    "25/12/3〜",
    "当サイトの記録から",
  ]);
});
