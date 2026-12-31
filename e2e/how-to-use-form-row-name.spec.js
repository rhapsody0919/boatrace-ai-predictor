// 使い方ガイドのデータ出走表の指標の説明は、表の行名（「勝率の変化」、#3995）と決まり手型の期間（過去90日）に合わせる。
// 「調子（勝率Δ）」「得意な勝ちパターン」と書かない（G1 束6④b の残り）
import { test, expect } from "./fixtures.js";

test("使い方ガイドの指標の説明は「勝率の変化」と決まり手型の期間を書く", async ({ page }) => {
  await page.goto("/how-to-use");
  const detail = page.locator(".step-detail", { hasText: "データ出走表に含まれる指標" });
  await expect(page.locator(".step-nav-btn").first()).toBeVisible();
  for (const btn of await page.locator(".step-nav-btn").all()) {
    if (await detail.isVisible()) break;
    await btn.click();
  }
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("勝率の変化: 今の全国勝率と約90日前の全国勝率の差");
  await expect(detail).toContainText("決まり手型: 過去90日の1着で最も多い決まり手");
  await expect(detail).not.toContainText("調子（勝率Δ）");
  await expect(detail).not.toContainText("得意な勝ちパターン");
});
