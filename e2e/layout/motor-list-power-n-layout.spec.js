// モーター情報の一覧: 当日のレースで機力指数の下に走数「(n=…)」が出ても、機力指数のセルは値と走数の2行に収まり、
// 横に溢れて隣の列へはみ出さない（M2、オーナー承認 2026-12-11）。過去のレースは機力指数が「-」で走数が出ないので、
// 時計を録画の日の朝に止め、当日のレース（常滑 10/11 8R）で開く
import { test, expect } from "../fixtures.js";

// 2026-10-11 08:00 JST（常滑 8R の前）
const MORNING = new Date("2026-10-10T23:00:00Z");

test("当日のレースの一覧の機力指数は、値の下に走数を出し、セルの幅に収まる", async ({ page }) => {
  await page.clock.setFixedTime(MORNING);
  await page.goto("/race/2026-10-11-08-05?tab=motor", { waitUntil: "domcontentloaded" });
  const cells = page.locator(".motor-ranking-table td.power-index");
  await expect(cells.first()).toBeVisible({ timeout: 90000 });
  const n = page.locator(".motor-ranking-table td.power-index .motor-power-n");
  await expect(n.first()).toHaveText(/^\(n=\d+\)$/, { timeout: 30000 });
  const boxes = await cells.evaluateAll((tds) =>
    tds.map((td) => {
      const value = td.querySelector(".motor-power-value");
      const count = td.querySelector(".motor-power-n");
      const cell = td.getBoundingClientRect();
      const v = value?.getBoundingClientRect();
      const c = count?.getBoundingClientRect();
      return {
        overflow: td.scrollWidth - td.clientWidth,
        // 走数は値の下の行（値の下端より下に始まる）
        below: !c || !v || c.top >= v.bottom - 1,
        inside: !c || (c.left >= cell.left - 1 && c.right <= cell.right + 1),
      };
    }),
  );
  for (const [i, b] of boxes.entries()) {
    expect(b.overflow, `${i + 1}行目のセルが横に溢れない`).toBeLessThanOrEqual(1);
    expect(b.below, `${i + 1}行目の走数は値の下の行`).toBe(true);
    expect(b.inside, `${i + 1}行目の走数はセルの中`).toBe(true);
  }
});
