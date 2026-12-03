// データ出走表のモーター2連率の行の「?」が、公式の値に落ちた艇の扱い（「公式」の印・最良の比べ合いから外す）を説明する（定義の統一 E-1 の後続）
import { test, expect } from "./fixtures.js";

// 当日のレース（自社の値の名前の行）にするため、時計をこのレースの日の朝へ戻す
const RACE = "/race/2026-09-27-02-11";

test("モーター2連率の「?」に、「公式」の印と最良の比べ合いから外す説明が出る", async ({ page, context }) => {
  await context.clock.setFixedTime("2026-09-27T08:00:00+09:00");
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: 30000 });
  const row = page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-full", { hasText: /^モーター2連率/ }) })
    .first();
  await row.locator(".term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("「公式」と書き");
  await expect(popover).toContainText("最良（金の枠）の比べ合いから外します");
});
