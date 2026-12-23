import { test, expect } from "./fixtures.js";

// 枠別情報の直近3期の行の見出しの下に出どころ「公式の期別成績」を添える（docs/design/period-units/spec.md、取りまとめ 12/22）。
// 直近3期は公式の期別の値なので、当サイトの記録の全期間より走数が多くなりうる。それを食い違いと読ませない。
// 2026-09-26 津5R: 公開済みの新しい3期は 2024/11/1〜2026/4/30（6艇の表の切り替えの横と同じ）。年をまたぐので2桁の年を付ける
const RACE = "/race/2026-09-26-09-05";

test("直近3期の行の直下に集計した期間と「公式の期別成績」が出る", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const row = page.locator(".rwit-today-row-recent3").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  // 見出しのセルは「直近3期」の字だけ。期間と出どころは直下の行
  await expect(row.locator("th")).toHaveText("直近3期");
  const source = page.locator(".rwit-today-row-recent3 + .rwit-today-recent3-source").first();
  await expect(source.locator(".rwit-today-label-range")).toHaveText([
    "24/11/1〜26/4/30",
    "公式の期別成績",
  ]);
});
