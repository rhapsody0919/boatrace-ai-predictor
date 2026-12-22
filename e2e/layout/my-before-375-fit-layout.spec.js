// /my の直前情報の3部品（展示・スタート・水面と進入）の表は、375px で6艇ぶんが横に送らず収まる（本番 2026-12-22 で6艇目が切れていた）。
// 気象の札は折り返しても1枚だけ段に残らない（3列）。録画の日の戸田1R
import { test, expect } from "../fixtures.js";

test("/my の直前情報の3部品: 375px で表が横にはみ出さず、6艇目まで見える", async ({ page }) => {
  test.skip(page.viewportSize().width !== 375, "375px の決まり");
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.before" }, { card: "myRace.before.start" }, { card: "myRace.before.water" }] }));
  });
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-before-water").locator(".drt-table")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("my-race-before").locator(".drt-table")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("my-race-before-start").locator(".drt-table")).toBeVisible({ timeout: 30000 });
  const widths = await page.locator(".my-before .drt-table").evaluateAll((tables) =>
    tables.map((t) => ({ table: t.scrollWidth, visible: t.parentElement.clientWidth, sixth: t.rows[0].cells[6] ? Math.round(t.rows[0].cells[6].getBoundingClientRect().right - t.parentElement.getBoundingClientRect().right) : null })));
  // 展示進入のセルは数字だけ（「1コース」を6列に並べると13px未満に追い込まれる）。行名に「（コース）」
  const water = page.getByTestId("my-race-before-water");
  await expect(water.locator(".drt-label-cell", { hasText: "展示進入（コース）" })).toHaveCount(1);
  const cells = await water.locator('[data-testid="exhibition-course"]').evaluateAll((els) => els.map((e) => e.firstChild.textContent.trim()));
  expect(cells.length, "6艇ぶん").toBe(6);
  for (const c of cells) expect(c).toMatch(/^\d$/);
  expect(widths.length, "3部品の表").toBe(3);
  for (const w of widths) expect(w.table, `表 ${JSON.stringify(w)} は見える幅に収まる`).toBeLessThanOrEqual(w.visible);
});
