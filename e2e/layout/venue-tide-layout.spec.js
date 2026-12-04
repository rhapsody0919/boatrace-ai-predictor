// 会場の特徴のカードの「潮と成績」（VenueTideSection）が、どの幅でも横にはみ出さないこと。
// 行は「名前｜棒｜率・差・件数」の3列で、名前・棒・値が重ならず、値（12,376レース中）が行の右端の中に収まる。
// 出典の長い URL は折り返して節の中に収まる（overflow-wrap:anywhere）。幅は layout-* の project ごと（375・768・1024・1440・1920）
import { test, expect } from "../fixtures.js";

test("潮と成績: 3列の行が重ならず、値と出典の URL が節の中に収まる", async ({ page }) => {
  await page.goto("/races/2026-09-24/3", { waitUntil: "domcontentloaded" });
  const section = page.getByTestId("venue-tide-section");
  await expect(section).toBeVisible({ timeout: 30000 });
  const m = await section.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll(".venue-tide-row")].map((row) => {
      const r = (sel) => row.querySelector(sel).getBoundingClientRect();
      return { row: row.getBoundingClientRect(), label: r(".venue-tide-row__label"), track: r(".venue-tide-track"), value: r(".venue-tide-row__value") };
    });
    const urls = [...el.querySelectorAll(".venue-tide-url")].map((a) => a.getBoundingClientRect().right);
    return { left: box.left, right: box.right, overflow: el.scrollWidth - el.clientWidth, rows, urls, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(m.page, "ページの横のはみ出し").toBeLessThanOrEqual(1);
  expect(m.overflow, "節の横のはみ出し").toBeLessThanOrEqual(1);
  expect(m.rows.length, "まくりと1コースの1着率で3行ずつ").toBe(6);
  for (const r of m.rows) {
    expect(r.label.right, "名前が棒に重ならない").toBeLessThanOrEqual(r.track.left + 1);
    expect(r.track.right, "棒が値に重ならない").toBeLessThanOrEqual(r.value.left + 1);
    expect(r.value.right, "値が行の中").toBeLessThanOrEqual(r.row.right + 1);
    expect(r.track.right - r.track.left, "棒の幅が残る").toBeGreaterThan(60);
  }
  expect(m.urls.length).toBe(2);
  for (const right of m.urls) expect(right, "URL が節の中で折り返す").toBeLessThanOrEqual(m.right + 1);
});
