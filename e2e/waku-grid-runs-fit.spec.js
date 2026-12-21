// 枠別情報の全コース表のセルの走数を「N走中」で出し（docs/knowledge/number-wording.md「狭い表では率の下の行に『N走中』」）、
// 375px の2連対率・3連対率のタブでも横にあふれず、走数を語の途中で折らないことを見る（前は「⚠100.0 (n=1)」で 398px／345px あふれた）。
// 30走未満の灰は race-waku-small-sample-muted.spec.js が見る
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

test("375px の全コース表は、3つの指標のタブとも横にあふれず、走数を「N走中」で出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // race-detail-course-1（smoke）と同じ入り方（録画あり）
  await page.goto("/races/2026-08-11");
  await page.locator(".venue-grid-card--open").first().click();
  await page.locator(".race-card .predict-btn").first().click();
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  await expect(page.locator(".rwit-today-table")).toBeVisible({ timeout: 30000 });
  await page.locator(".rwit-fold-summary").click();
  const wrapper = page.locator(".rwit-grid-wrapper");
  await expect(page.locator(".rwit-grid tbody .rwit-grid-n").first()).toHaveText(/^\d+走中$/);
  for (const metric of ["1着率", "2連対率", "3連対率"]) {
    await page.locator(".rwit-chip", { hasText: metric }).click();
    await expect(page.locator(".rwit-card-sub", { hasText: metric })).toBeVisible();
    const [scroll, client] = await wrapper.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(scroll, `${metric} のタブで横にあふれない`).toBeLessThanOrEqual(client + 1);
    // 「24走中」を「24走／中」と語の途中で折らない（あふれを折れで隠さない）
    const wrapped = await page.locator(".rwit-grid tbody .rwit-grid-n").evaluateAll((els) =>
      els.filter((e) => e.offsetHeight > parseFloat(getComputedStyle(e).fontSize) * 1.6).map((e) => e.textContent),
    );
    expect(wrapped, `${metric} のタブで走数が1行に収まる`).toEqual([]);
  }
  // 「(n=」の形は残らない
  await expect(page.locator(".rwit-grid", { hasText: "(n=" })).toHaveCount(0);
});
