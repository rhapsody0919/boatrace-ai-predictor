// 結果タブのスタート隊形の絵で、ST の数字と「最速」が絵の右端で切れず、どの数字もスリットの線を横切らないこと
// （スリットの近くの最速の艇は「0.01 最速」の「最速」が右端で切れ、線が字を横切っていた。2026-12-11）。録画にある戸田9R
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-19-02-09";

test("隊形の絵の ST の数字は絵の中に収まり、スリットの線を横切らない", async ({ page }) => {
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await page.locator(".race-tabs-btn", { hasText: /^結果$/ }).click();
  const svg = page.locator(".rr-formation-svg");
  await expect(svg).toBeVisible({ timeout: 30000 });
  await svg.scrollIntoViewIfNeeded();
  const m = await svg.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const slit = el.querySelector(".rr-fm-slit").getBoundingClientRect().left;
    const labels = [...el.querySelectorAll(".rr-fm-st")].map((t) => {
      const r = t.getBoundingClientRect();
      return { text: t.textContent, left: r.left, right: r.right };
    });
    return { left: box.left, right: box.right, slit, labels };
  });
  expect(m.labels.length).toBeGreaterThanOrEqual(6);
  const fastest = m.labels.filter((l) => l.text.includes("最速"));
  expect(fastest).toHaveLength(1);
  for (const l of m.labels) {
    expect(l.right, `${l.text} が右端で切れる`).toBeLessThanOrEqual(m.right + 0.5);
    expect(l.left, `${l.text} が左へはみ出す`).toBeGreaterThanOrEqual(m.left - 0.5);
  }
  for (const l of m.labels) {
    expect(l.left < m.slit && m.slit < l.right, `${l.text} がスリットの線を横切る`).toBe(false);
  }
});
