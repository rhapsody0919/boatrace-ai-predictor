import { test, expect } from "./fixtures.js";

// 枠別情報の直近3期の行の見出しの下に出どころ「公式の期別成績」を添える（docs/design/period-units/spec.md、取りまとめ 12/22）。
// 直近3期は公式の期別の値なので、当サイトの記録の全期間より走数が多くなりうる。それを食い違いと読ませない
const RACE = "/race/2026-09-26-09-05";

test("直近3期の行の見出しの下に「公式の期別成績」と出る", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const row = page.locator(".rwit-today-row-recent3").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(row.locator(".rwit-today-label-name")).toHaveText("直近3期");
  await expect(row.locator(".rwit-today-label-range")).toHaveText(
    "公式の期別成績",
  );
});
