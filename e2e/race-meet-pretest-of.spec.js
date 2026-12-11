// 今節の展示の線の前検の順位に、同じ日の公式の前検の表の人数で「N人中」を添えること（M2、オーナー承認 12/11・母数は取りまとめ 12/11）
// 併催・順位が人数を超えるときに順位だけにする分かれと、次の節の行が混ざらないことは verify-pretest-rank-of.js が見る
import { test, expect } from "./fixtures.js";

test("今節の展示の見出しは「前検 6.72（47人中39位）」", async ({ page }) => {
  test.slow();
  await page.goto("/race/2026-09-28-09-11");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  const head = page.locator(".rmt-spark-head").nth(1);
  await expect(head).toContainText("前検 6.72（47人中39位）", { timeout: 60000 });
  // 「?」に母数の定義（その日の公式の前検の表でタイムがある選手の数）と、順位だけになる場合を書く
  await head.locator("button").click();
  await expect(page.getByText("その日の公式の前検の表で、タイムがある選手の数です")).toBeVisible();
});
