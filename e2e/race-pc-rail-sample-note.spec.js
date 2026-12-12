// 1440px の左の面（出走6艇）の全国勝率・モーター2連率の「?」に、公式の出走表は走数を載せないので走数を出さない旨を書く
// （M2 タブの外: 母数、12/12。出典 docs/knowledge/data-definitions.md「出走表に出走回数は載らず」）
import { test, expect } from "./fixtures.js";

test("左の面の数字の「?」に、公式の出走表に出走数が載らない旨と、表と同じ窓の書き方が出る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/race/2026-09-29-16-12");
  const rail = page.getByTestId("race-pc-rail");
  await expect(rail).toBeVisible({ timeout: 30000 });
  await rail.locator(".race-entrants__legend .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(
    "公式の出走表に出走数は載らないため、出走数は出せません",
  );
  // 全国勝率の窓は、データ出走表の「?」と同じ「節の初日の月を含む6か月」で書く（ファン評価 P2）
  await expect(page.locator(".term-hint__popover")).toContainText("節の初日の月を含む6か月");
});
