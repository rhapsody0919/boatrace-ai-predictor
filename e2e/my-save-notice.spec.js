// /my を初めて開いた人に「保存はこのブラウザの中だけ」の案内を1行出す（オーナー 2026-12-24）。
// 初回に出る → 閉じる → 再読み込みで出ない。閉じた記録は boatai-user: の名前空間（キャッシュの全削除で消えない）
import { test, expect } from "./fixtures.js";

const notice = (page) => page.getByTestId("my-save-notice");

test("初めて開くと保存の案内が出て、閉じると再読み込みの後も出ない", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(notice(page)).toBeVisible({ timeout: 30000 });
  await expect(notice(page)).toContainText("このブラウザだけに残る");
  await notice(page).getByRole("button", { name: "この案内を隠す" }).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("boatai-user:my-save-notice-dismissed"))).toBe("1");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("tab", { name: "レース" })).toBeVisible({ timeout: 30000 }); // 板の描画の後
  await expect(notice(page)).toHaveCount(0);
});

test("キャッシュの全削除（boatai: の接頭辞の掃除）の後も、閉じた記録は残る", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:my-save-notice-dismissed", "1");
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("tab", { name: "レース" })).toBeVisible({ timeout: 30000 });
  await expect(notice(page)).toHaveCount(0);
});
