// 基本情報タブの「今の値」の平均ST の題に、選んだ期を名前として出す（定義の統一 §4.3 の1、E-5）。
// 期が「公式」なら公式の期別成績、「今期」等なら当サイトの集計で、同じ題のまま中身が入れ替わっていた
import { test, expect } from "./fixtures.js";

// basic-info-official-period と同じレース（録画あり）
const RACE = "/race/2026-10-09-20-09";

test("平均ST の今の値の題は、期「公式」で「平均ST（公式）の今の値」、「今期」で「平均ST（今期）の今の値」", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await page.locator(".rbit-period-details summary").click({ timeout: 30000 });
  await page.locator(".rbit-chip", { hasText: "平均ST" }).click();
  const title = page.locator(".trc-title").first();
  await expect(title).toHaveText("平均ST（公式）の今の値", { timeout: 30000 });
  await page.locator(".rbit-period-details .rbit-chip", { hasText: "今期" }).click();
  await expect(title).toHaveText("平均ST（今期）の今の値");
  // ほかの指標も、当サイトの集計（今期）なら題に期を出す（E-5b）
  await page.locator(".rbit-chip", { hasText: "2連対率" }).click();
  await expect(title).toHaveText("2連対率（今期）の今の値");
});
