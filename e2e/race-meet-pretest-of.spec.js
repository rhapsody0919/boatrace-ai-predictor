// 今節の展示の線の前検の順位に、比べる表と同じ母数（今節の選手の数）で「N人中」を添えること（M2、オーナー承認 12/11）
// 順位が母数を超えるときに順位だけにする分かれは verify-pretest-rank-of.js が見る
import { test, expect } from "./fixtures.js";

test("今節の展示の見出しは「前検 6.72（47人中39位）」", async ({ page }) => {
  test.slow();
  await page.goto("/race/2026-09-28-09-11");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  const head = page.locator(".rmt-spark-head").nth(1);
  await expect(head).toContainText("前検 6.72（47人中39位）", { timeout: 60000 });
  await head.locator("button").click();
  await expect(page.getByText("前検の「N人中」は、出走表に名前が載った今節の選手の数です")).toBeVisible();
});
