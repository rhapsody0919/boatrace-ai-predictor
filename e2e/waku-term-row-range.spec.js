import { test, expect } from "./fixtures.js";

// 枠別情報の今期・前の期の行の見出しの下に、集計した期間を添える（docs/design/period-units/spec.md、#5459 のファン評価 P2）。
// 2026-09-26 津5R: 今期は 5/1〜。前の期（2025/11/1〜2026/4/30）は当サイトの記録の始まり（2025/12/3）で切れるので
// 「25/12/3〜26/4/30」と「当サイトの記録から」の2行。
// 当地などの行には添えない
const RACE = "/race/2026-09-26-09-05";

test("今期・前の期の行に集計した期間が出て、記録の始まりで切れた前の期は年つきの範囲と理由が出る", async ({
  page,
}) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const rows = page.locator(".rwit-today-row:not(.rwit-today-row-recent3)");
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  await expect(rows.nth(0).locator(".rwit-today-label-range")).toHaveText("5/1〜");
  await expect(rows.nth(1).locator(".rwit-today-label-range")).toHaveText([
    "25/12/3〜26/4/30",
    "当サイトの記録から",
  ]);
  // 全期間（2）にも初日を添えるようになったので外す（period-units spec §5 の5）
  for (const i of [3, 4, 5]) {
    await expect(rows.nth(i).locator(".rwit-today-label-range")).toHaveCount(0);
  }
});
