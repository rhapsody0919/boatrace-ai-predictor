// 今節タブの「6艇の今節」の注（オーナー承認 2026-12-09、plan.md §14）: 目安は表の下に1文（点線の名前つき）だけ残し、点線の意味・何走時点か・順位の出どころは列「節内順位」の「?」、金枠の凡例は見出しの「?」へ移す（消さない）
import { test, expect } from "./fixtures.js";

async function hintText(page, scope) {
  await scope.locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toBeVisible();
  const text = await pop.innerText();
  await page.keyboard.press("Escape");
  return text;
}

test("目安は1文で残し、読み方と順位の出どころは節内順位の「?」、金枠の凡例は見出しの「?」にある", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/race/2026-09-29-16-12");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).first().click();
  await expect(page.locator(".rmt-compare tbody tr").first()).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".rmt-border-note")).toHaveText("準優の目安は18位（6.00）＝青い点線。");
  await expect(page.locator(".rmt-rank-note, .rmt-table-notes")).toHaveCount(0);
  const rank = await hintText(page, page.locator(".rmt-compare thead th", { hasText: "節内順位" }));
  for (const want of ["青い点線より上が準優の目安内", "走した時点の目安", "節内順位は当社計算です"])
    expect(rank).toContain(want);
  expect(await hintText(page, page.locator(".rmt-card-title").first())).toContain("金の枠は6艇の中で最も良い値");
});
