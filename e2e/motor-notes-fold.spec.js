import { test, expect } from "./fixtures.js";

/**
 * /winning-technique?tab=motor のモーター別コース成績の下の長い注記は、1行に畳んで全文を「?」の中へ
 * （オーナー 2026-12-16「モーター表の下以降は文字が多い」）。児島 2026-09-30 7R（motor-strength-compare.spec.js と同じ録画）。
 */
const KOJIMA_7R =
  "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";

test("コース別の説明は1行に畳み、前付けのずれの断りは「?」の中", async ({ page }) => {
  await page.goto(KOJIMA_7R);
  await page.locator(".motor-ranking-row").first().click({ timeout: 30000 });
  const grid = page.locator(".motor-waku-stats-grid");
  await expect(grid).toBeVisible({ timeout: 30000 });
  const note = grid.locator(".table-note").last();
  await expect(note).toContainText("このモーターが実際に進入した番号");
  // 畳む前の全文にあった前付けの断りは、押すまで画面に出ない
  await expect(note).not.toContainText("前付けがあるレース");
  await note.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("前付けがあるレース");
});
