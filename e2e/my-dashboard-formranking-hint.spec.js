// /my の「勝率の変化」の題の横の「?」（spec §2、wording-editor 2026-12-01）。何の5人か・下がった選手は分析の
// 「勝率の変化」のタブ・約90日前のデータがある選手が対象でデビュー直後は上位に出やすい、を出す
import { test, expect } from "./fixtures.js";

test("勝率の変化の題の横の「?」で、何の5人か・下がった選手の見どころ・新人の注意が出る", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.formRanking" }] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const title = page.locator(".my-part .frd-title");
  await expect(title).toBeVisible({ timeout: 30000 });
  await title.getByRole("button").click();
  const hint = page.getByText(/約90日前より上がった幅の大きい順に5人/);
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("「勝率の変化」のタブ");
  await expect(hint).toContainText("デビュー直後は約90日前の勝率が0.00");
  await expect(hint).not.toContainText("0%"); // 勝率は着順点の平均で割合ではない（ファン評価 P2）
});
