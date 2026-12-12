// 今節の ST の線の見出しの「?」に、集計期間（今節と通常の2つの範囲）が出ること（M2、plan.md §14 の型 A・B）
// 今節は M/D、通常は年をまたぐので Y/M/D。展示の見出しの「?」には期間を出さない（「?」の文は ST と共有している）
import { test, expect } from "./fixtures.js";

test("今節の ST の見出しの「?」に今節と通常の期間が出る", async ({ page }) => {
  test.slow();
  await page.goto("/race/2026-09-28-09-11");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  const box = page.locator(".rmt-sparks");
  await expect(box.locator(".rmt-spark").first()).toBeVisible({
    timeout: 60000,
  });
  const hints = box.locator(".rmt-spark-title .term-hint__button");
  await hints.nth(0).click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("集計期間");
  await expect(pop).toContainText(
    /今節 \d+\/\d+(〜\d+\/\d+)?（このレースの前まで）／通常 \d{4}\/\d+\/\d+〜\d{4}\/\d+\/\d+（今節を除く。F・L を除く）/,
  );
  await expect(pop).toContainText("出遅れ（L）");
  // 見出しの横・図の下に期間は直に書かない
  await expect(box).not.toContainText("このレースの前まで");
  await page.keyboard.press("Escape");
  await hints.nth(1).click();
  await expect(page.locator(".term-hint__popover")).not.toContainText("集計期間");
});
