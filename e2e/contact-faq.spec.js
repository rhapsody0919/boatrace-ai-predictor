import { test, expect } from "./fixtures.js";

/**
 * /contact の「よくある質問」に、今の画面に無い物の案内を出さない（2026-12-24）。
 *
 * 展開予測の的中率は画面から外れた（BOA-822）ので、数字と「精度ダッシュボード」を出さない。
 * 予想に Claude を使うという説明も出さない。
 */
test("問い合わせのよくある質問に、廃止した展開予測の的中率と予測ロジックの説明が無い", async ({
  page,
}) => {
  await page.goto("/contact", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByText("舟券の購入代行はしてもらえますか？"),
  ).toBeVisible();
  const body = page.locator("body");
  await expect(body).not.toContainText("展開予測の的中率");
  await expect(body).not.toContainText("精度ダッシュボード");
  await expect(body).not.toContainText("Claude Sonnet");
});
