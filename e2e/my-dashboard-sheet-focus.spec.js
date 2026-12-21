// /my の「＋パネルを足す」の板のキーボード（T4c-1・T4c-2 のファン評価 P2）。Tab は板の中で回り、Esc で閉じると
// 開いたボタンへ戻る。☆の選びの段に入ると「‹ 戻る」へ、戻ると元の行へフォーカスが移る。開いている間は背後が動かない
import { test, expect } from "./fixtures.js";

const inDialog = (page) => page.evaluate(() => !!document.activeElement?.closest("[role='dialog']"));

async function openByKeyboard(page) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [4320], venues: [] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const add = page.locator(".my-dashboard__add");
  await expect(add).toBeVisible({ timeout: 20000 });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  return add;
}

test("Tab は板の中で回り、Esc で閉じると開いたボタンへ戻る。開いている間は背後が動かない", async ({ page }) => {
  const add = await openByKeyboard(page);
  await expect(page.locator(".my-add-sheet__close")).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    expect(await inDialog(page)).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await inDialog(page)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(add).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
});

test("☆の選びの段に入ると「‹ 戻る」へ、戻ると元の行へフォーカスが移る", async ({ page }) => {
  await openByKeyboard(page);
  const dialog = page.getByRole("dialog");
  const racerRow = dialog.locator("[data-card='racer.courseStats']");
  await racerRow.focus();
  await page.keyboard.press("Enter");
  const back = dialog.locator(".my-add-sheet__back");
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.locator("[data-card='racer.courseStats']")).toBeFocused();
});
