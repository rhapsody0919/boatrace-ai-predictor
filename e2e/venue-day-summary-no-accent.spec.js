import { test, expect } from "./fixtures.js";

// この日の水面傾向の1行要約で、1号艇の逃げ率だけを強調色で目立たせない（plan.md §14、部品 V-24）
test("1行要約の逃げ率は本文と同じ字の色で出す", async ({ page }) => {
  await page.goto("/races/2026-08-11");
  await page.locator(".venue-grid-card--open").first().click();
  await page.locator(".race-card .predict-btn").first().click();
  const lede = page.locator(".vds-lede");
  await expect(lede).toContainText("1号艇の逃げ率", { timeout: 25000 });
  await expect(lede.locator(".vds-lede-accent")).toHaveCount(0);
  const [ledeColor, spans] = await lede.evaluate((el) => [
    getComputedStyle(el).color,
    [...el.querySelectorAll("span")].map((s) => getComputedStyle(s).color),
  ]);
  for (const c of spans) expect(c).toBe(ledeColor);
});
