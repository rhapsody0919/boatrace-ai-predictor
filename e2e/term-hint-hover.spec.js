// 「?」（TermHintButton）は、PC（マウス）では重ねるだけで開き、離すと閉じる。押すと開いたままになる。
// スマホ（タッチ）は今までどおり押して開く。キーボードの Enter・Esc も今までどおり（2026-12-03 オーナー「「?」などの hover にする認識だった」）
import { test, expect } from "./fixtures.js";

async function openVenue(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: { generatedAt: null, updatedAt: null, races: [] } }),
  );
  await page.goto("/venue/22", { waitUntil: "domcontentloaded" });
  const table = page.getByTestId("venue-course-table");
  await expect(table).toBeVisible({ timeout: 20000 });
  return table.locator("thead .term-hint__button").first();
}

test("マウスを重ねると開き、離すと閉じる。吹き出しの上にいる間は閉じない", async ({ page }) => {
  const button = await openVenue(page);
  const popover = page.locator(".term-hint__popover");
  await button.hover();
  await expect(popover).toBeVisible();
  // 「?」から吹き出しへ動いても閉じない
  const box = await popover.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await page.waitForTimeout(400);
  await expect(popover).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(popover).toBeHidden();
});

test("重ねて開いた後に押すと開いたままになり、もう一度押すと閉じる", async ({ page }) => {
  const button = await openVenue(page);
  const popover = page.locator(".term-hint__popover");
  await button.hover();
  await expect(popover).toBeVisible();
  await button.click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  await expect(popover).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await button.click();
  await expect(popover).toBeHidden();
});

test("タッチの重なりでは開かない（押して開く）", async ({ page }) => {
  const button = await openVenue(page);
  await button.evaluate((el) =>
    el.dispatchEvent(
      new PointerEvent("pointerover", { pointerType: "touch", bubbles: true, composed: true }),
    ),
  );
  await page.waitForTimeout(300);
  await expect(page.locator(".term-hint__popover")).toBeHidden();
});

test("キーボードは Enter で開き、Esc で閉じて「?」へ戻る", async ({ page }) => {
  const button = await openVenue(page);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".term-hint__popover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".term-hint__popover")).toBeHidden();
  await expect(button).toBeFocused();
});

test("通りすがり（重ねて250ms以内に離す）では開かない", async ({ page }) => {
  const button = await openVenue(page);
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(80);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  await expect(page.locator(".term-hint__popover")).toBeHidden();
});
