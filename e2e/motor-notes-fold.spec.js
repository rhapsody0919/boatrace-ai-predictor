import { test, expect } from "./fixtures.js";

/**
 * /winning-technique?tab=motor の表の下の長い注記は「?」へ畳む
 * （オーナー 2026-12-16「モーター表の下以降は文字が多い」）。
 * 児島 2026-09-30 7R（motor-strength-compare.spec.js と同じ録画）を使う。
 */
const KOJIMA_7R =
  "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";

test("出典の長い断りは1行に畳み、詳細は「?」の中", async ({ page }) => {
  await page.goto(KOJIMA_7R);
  const note = page.locator(".motor-official-source-note");
  await expect(note).toBeVisible({ timeout: 30000 });
  // 畳む前の全文にあった「そのレース日以前で最新の各会場公式サイトの値」は画面に出ない
  await expect(note).not.toContainText("そのレース日以前で最新");
  await expect(note).toContainText("BOAT RACE オフィシャルウェブサイト");
  await note.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("そのレース日以前で最新");
});
