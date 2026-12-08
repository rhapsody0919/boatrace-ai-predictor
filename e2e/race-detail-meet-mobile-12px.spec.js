// 今節タブの 375px の字（オーナー承認 2026-12-08）: 10.4px（--font-size-2xs）の字を残さず 12px にし、ページは横にはみ出さない（早見の表は横に送る）
// px を直に持つ図の吹き出し（trc-tip*）等は、この承認の範囲の外なので見ない
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

test("375px: 今節タブに 10.4px の字が無く（SVG の図を除く）、ページは横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "今節" }).first().click();
  await expect(page.locator(".rmt-forecast-table")).toBeVisible({ timeout: 30000 });
  const small = await page.evaluate(() => {
    const out = new Set();
    for (const el of document.querySelectorAll(".race-meet-tab *")) {
      if (el.closest("svg") || el.closest(".term-hint")) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (!el.getBoundingClientRect().width) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (Math.abs(px - 10.4) < 0.05) out.add(`${el.className?.toString().split(" ")[0] || el.tagName} ${px}`);
    }
    return [...out];
  });
  expect(small, "10.4px の字").toEqual([]);
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(1);
});
