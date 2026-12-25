// 直前情報の展示情報の表で、展示タイムのすぐ下にモーターとボートの号機と2連率が6艇ぶん出る
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

// 多摩川G1 12R（race-detail-before-info-pc-layout.spec.js と同じ録画のレース）
const PATH = "/race/2026-09-21-05-12?tab=beforeInfo";
const CELL = /^(\d+\.\d%|—)No\.\d+$/;

test("展示タイムの下にモーター・ボートの番号と2連率が出て、ボートには最良の印が付かない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const rows = page.locator(".race-before-info-tab .drt-table tbody tr");
  const labels = rows.locator(".drt-label-cell .drt-label-full");
  await expect(labels.filter({ hasText: "ボート2連率（公式）" })).toHaveCount(1, { timeout: 60_000 });
  const texts = await labels.allTextContents();
  const at = texts.indexOf("展示タイム");
  expect(at).toBeGreaterThanOrEqual(0);
  expect(texts[at + 1]).toMatch(/^モーター2連率/);
  expect(texts[at + 2]).toBe("ボート2連率（公式）");
  for (const offset of [1, 2]) {
    await expect(rows.nth(at + offset).locator("td.drt-cell")).toHaveText(Array(6).fill(CELL), { timeout: 60_000 });
  }
  await expect(rows.nth(at + 2).locator("td.drt-best")).toHaveCount(0);
});
