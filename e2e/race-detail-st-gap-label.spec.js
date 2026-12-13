// 守る物: 375px の「想定コースの ST の履歴」で、「N日あき」の札が縦軸の頭の字（秒（上ほど速い））に重ならない
import { test, expect } from "./fixtures.js";

test("375px: ST の履歴の「日あき」の札は縦軸の頭の字と重ならない", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/race/2026-09-29-16-12?tab=waku", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".trc-axisnote", { hasText: "日あき" }).first()).toBeVisible({ timeout: 60000 });
  const result = await page.evaluate(() => {
    const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const out = { notes: 0, units: 0, overlaps: 0 };
    for (const svg of document.querySelectorAll("svg")) {
      const notes = [...svg.querySelectorAll(".trc-axisnote")].filter((n) => n.textContent.includes("日あき"));
      const units = [...svg.querySelectorAll("text")].filter((n) => n.textContent.trim().startsWith("秒"));
      out.notes += notes.length;
      out.units += units.length;
      for (const n of notes)
        for (const u of units)
          if (hit(n.getBoundingClientRect(), u.getBoundingClientRect())) out.overlaps += 1;
    }
    return out;
  });
  expect(result.notes).toBeGreaterThan(0);
  expect(result.units).toBeGreaterThan(0);
  expect(result.overlaps).toBe(0);
});
