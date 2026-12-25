// レース詳細のデータ出走表と一覧カードのミニ出走表で、モーターの行のすぐ下にボートの番号と公式の2連率の行が6艇ぶん出る
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

// 録画にある例のレース（2026-10-06 徳山10R）
const DATE = "2026-10-06";
const VENUE = 18;
const RACE_INDEX = 9;
const CELL = /^(\d+\.\d%|—)No\.\d+$/;

async function expectBoatRow(rows, labelSelector, motorLabel, boatLabel) {
  const labels = await rows.locator(labelSelector).allTextContents();
  const motor = labels.findIndex((l) => l.startsWith(motorLabel));
  expect(motor).toBeGreaterThanOrEqual(0);
  expect(labels[motor + 1]).toBe(boatLabel);
  const cells = rows.nth(motor + 1).locator("td:not(:first-child)");
  await expect(cells).toHaveText(Array(6).fill(CELL));
  // モーターの行も号機を同じ形で持つ
  await expect(rows.nth(motor).locator("td:not(:first-child)")).toHaveText(Array(6).fill(CELL), { timeout: 60_000 });
}

test("レース詳細のデータ出走表のモーターの下に、ボートの番号と2連率が出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/race/${DATE}-${VENUE}-${RACE_INDEX + 1}`, { waitUntil: "domcontentloaded" });
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: 60_000 });
  await expectBoatRow(page.locator(".drt-table tbody tr"), ".drt-label-full", "モーター2連率", "ボート2連率（公式）");
});

test("一覧カードのミニ出走表は、開かなくてもモーターの下にボートが出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/races/${DATE}/${VENUE}`, { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").nth(RACE_INDEX);
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 60_000 });
  await expectBoatRow(card.locator(".rcdt-table tbody tr"), ".rcdt-label-cell", "モーター", "ボート");
});
