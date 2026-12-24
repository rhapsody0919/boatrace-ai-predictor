// 推し会場派の中身は、一般戦・G3 の会場でも5つとも中身が出る物にする。今節の得点率と準優ボーダー（venue.meet）は SG・G1・G2 以外の節では
// 「この開催は節ページの対象外です」の1文だけになる（2026-12-25 の本番、唐津 G3）ので、中身が静的な集計の「会場の決まり手の割合」に替える。venue.meet は＋パネルの一覧には残る
import { test, expect } from "./fixtures.js";

test("推し会場派で会場を選ぶと、中身に「会場の決まり手の割合」があり「会場の今節の得点率」は無く、決定すると決まり手のパネルが板に入る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator(".my-add-sets__card").filter({ hasText: "推し会場派" }).click();
  await dialog.getByRole("button", { name: "住之江", exact: true }).click();
  const preview = dialog.getByTestId("my-set-preview");
  await expect(preview.locator("[data-card]")).toHaveCount(5);
  await expect(preview).toContainText("会場の決まり手の割合");
  await expect(preview).not.toContainText("会場の今節の得点率");
  await preview.getByRole("button", { name: /足す予定に入れる/ }).click();
  await dialog.locator(".my-add-sheet__bar").getByRole("button", { name: "決定" }).click();
  await expect(page.locator(".my-part__title h2").filter({ hasText: "住之江の決まり手の割合" })).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".my-part__title h2").filter({ hasText: "住之江の今節の得点率" })).toHaveCount(0);
});

test("今節の得点率のパネルは、＋パネルの一覧には残る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /会場の今節の得点率/ })).toBeVisible({ timeout: 20000 });
});
