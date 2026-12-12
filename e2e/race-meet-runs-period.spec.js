// 今節の日別の表（選んだ選手の今節の走）の見出しの「?」に、集計期間の1行が出ること（M2、plan.md §14）
// 期間は表の行の本当の範囲。6艇の推移の横軸の「?」と同じ書式（「今節の…（このレースの前まで）」）
import { test, expect } from "./fixtures.js";

test("今節の日別の表の見出しの「?」に集計期間が出る", async ({ page }) => {
  test.slow();
  await page.goto("/race/2026-09-28-09-11");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  const rows = page.locator(".race-meet-tab .race-history-table tbody tr");
  await expect(rows.first()).toBeVisible({ timeout: 60000 });
  // 表の最初の走の日（行の日付セル）が、期間の始まりと一致する
  const firstDay = (await rows.first().locator("td").nth(0).innerText()).trim();
  const lastDay = (await rows.last().locator("td").nth(0).innerText()).trim();
  const head = page.locator(".rmt-runs-title");
  await expect(head).toContainText("今節の走");
  await head.locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("集計期間");
  await expect(pop).toContainText(
    firstDay === lastDay
      ? `今節の${firstDay}（このレースの前まで）`
      : `今節の${firstDay}〜${lastDay}（このレースの前まで）`,
  );
  // 期間は見出し・表の下には直に書かない
  await expect(head).not.toContainText("このレースの前まで");
});
