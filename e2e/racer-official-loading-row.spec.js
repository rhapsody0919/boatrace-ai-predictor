// 公式の期別成績の待ちの枠の空の行を、最新の期の行と取り違えない。枠の行に本物の印 .racer-official-sub があると、
// 遅れて届く間に「先頭の行の集計期間」を読む試験が空の文字を読んで落ちた（#4826 の CI、racer-official-stats.spec.js の「集計期間」）
import { test, expect } from "./fixtures.js";
test("期別成績が遅れて届いても先頭の行の集計期間が読める", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/rest/v1/racer_period_stats*", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fallback();
  });
  await page.goto("/racer/3941");
  const note = await page
    .locator(".racer-official-stats .racer-official-table tbody tr")
    .first()
    .locator("th .racer-official-sub")
    .innerText();
  expect(note.match(/(\d{4}\/\d{2}\/\d{2}〜\d{4}\/\d{2}\/\d{2})/)?.[1]).toBeTruthy();
});
