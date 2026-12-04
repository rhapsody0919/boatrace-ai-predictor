// /my の並べる単位の呼び名は「パネル」（オーナー 2026-12-04。「部品」は直前情報の「部品交換」とかぶる）。
// 足すボタン・板の見出し・戻るに「パネル」が出て、/my の画面に「部品」の字が出ない
import { test, expect } from "./fixtures.js";

test("足すボタン・板の見出し・戻るは「パネル」で、画面に「部品」の字が無い", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [4320], venues: [] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const add = page.locator(".my-dashboard__add");
  await expect(add).toHaveText("＋ パネルを足す（6 / 12）", { timeout: 20000 });
  await add.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("#my-add-sheet-title")).toHaveText("今日のボードにパネルを足す（6 / 12）");
  await dialog.getByRole("button", { name: /選手の進入コース別成績/ }).click();
  await expect(dialog.getByRole("button", { name: "‹ パネルの一覧へ戻る" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("部品");
});
