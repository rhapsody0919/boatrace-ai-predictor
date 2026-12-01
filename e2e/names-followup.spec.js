import { test, expect } from "./fixtures.js";

// メニューの名前（#3984）・/races のパンくず（#3988）の続き（導線の点検 2026-12-01）。
// About・FAQ が /accuracy を旧い名前「精度分析」で案内していると、メニューから名前が消えて行き先を探せない（ファン評価）。
// 過去のレース詳細のパンくずは、英語などでも「過去のレース結果」と同じ意味の名前にする
test("About と FAQ は /accuracy を「イン崩れ注意度の実績」と呼ぶ", async ({ page }) => {
  // イン崩れ注意度の文は機能フラグの裏（?caution=1 で出す。about-in-caution.spec.js と同じ）
  await page.goto("/about?caution=1", { waitUntil: "domcontentloaded" });
  await expect(page.locator("body")).toContainText("「イン崩れ注意度の実績」ページで公開しています", { timeout: 20000 });
  await expect(page.locator("body")).not.toContainText("「精度分析」");

  // FAQ は質問を開いたときだけ答えを描く
  await page.goto("/faq?caution=1", { waitUntil: "domcontentloaded" });
  await page.getByText("イン崩れ注意度の実績はどこで確認できますか？").click();
  await expect(page.locator("body")).toContainText("「イン崩れ注意度の実績」ページで、", { timeout: 20000 });
  await expect(page.locator("body")).not.toContainText("「精度分析」");
});

test("英語の過去のレース詳細のパンくずは Past Race Results", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/en/race/2026-10-16-01-01", { waitUntil: "domcontentloaded" });
  const crumb = page.getByRole("navigation", { name: /breadcrumb|パンくず/i });
  await expect(crumb).toContainText("Past Race Results", { timeout: 30000 });
  await expect(crumb).not.toContainText("Past Predictions");
});
