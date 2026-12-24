// /my を開いてすぐの画面（既定の板の案内の帯）に4つのセット（軸派・穴狙い派・推し活選手派・推し会場派）を並べる（オーナー 2026-12-24）。
// 札は＋パネルの先頭と同じ部品（MySetCards）。押すと、そのセットを選んだ状態で足す板が開く（主語の要るセットは主語を選ぶ段、要らないセットはできるボードの段）
import { test, expect } from "./fixtures.js";

const banner = (page) => page.locator(".my-dashboard__banner");
const cards = (page) => banner(page).locator(".my-add-sets__card");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
});

test("最初の画面の帯にセットが4つ並び、軸派を押すと足す板がそのセットのできるボードで開く", async ({ page }) => {
  await expect(cards(page)).toHaveCount(4, { timeout: 30000 });
  for (const name of ["軸派", "穴狙い派", "推し活選手派", "推し会場派"]) await expect(cards(page).filter({ hasText: name })).toHaveCount(1);
  await cards(page).filter({ hasText: "軸派" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("my-set-preview")).toContainText("軸派");
  await expect(sheet.getByTestId("my-set-preview").locator("[data-card]").first()).toBeVisible();
});

test("推し会場派を押すと、足す板が会場を選ぶ段で開く", async ({ page }) => {
  await expect(cards(page)).toHaveCount(4, { timeout: 30000 });
  await cards(page).filter({ hasText: "推し会場派" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".my-add-sheet__group")).toContainText("推し会場派");
  await expect(sheet.locator(".my-add-sheet__opt--venue").first()).toBeVisible();
});
