// /ai-prediction の畳む節は、右端の開閉の印（閉じ ▼・開き ▲）で折りたたみと分かり、行の右端を押しても開くこと
// （印が無く、折りたたみか分からなかった。オーナー 2026-12-24）
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

test("畳む節は右端に開閉の印があり、行の右端を押すと開く", async ({ page }) => {
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.goto("/ai-prediction");
  const summaries = page.locator("main.ai-pred details.ai-pred__fold > summary");
  await expect(summaries.first()).toBeVisible({ timeout: 30000 });
  const mark = (s) => s.evaluate((el) => getComputedStyle(el, "::after").content);
  expect(await summaries.count()).toBeGreaterThanOrEqual(2);
  for (const s of await summaries.all()) {
    expect(await mark(s)).toBe('"▼"');
    await s.scrollIntoViewIfNeeded();
    const box = await s.boundingBox();
    await s.click({ position: { x: box.width - 8, y: box.height / 2 } });
    await expect(s.locator("xpath=..")).toHaveAttribute("open", "");
    expect(await mark(s)).toBe('"▲"');
  }
});
