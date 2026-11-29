// 基本情報の条件別の「前期」の箱の下に、直近5期を列にした表（R-10）。値は公式の期別成績で、左が古い。
// 若松9R 2026-10-09 の1号艇（録画）: 勝率 5.46・5.72・6.55・5.75・7.01、右端は箱の前期と同じ
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });
const RACE = "2026-10-09-20-09";

async function openTable(page) {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/race/${RACE}`);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, {
    timeout: 30000,
  });
  await page.locator(".rbit-bar-row").first().click();
  await page.locator(".rbit-expanded-tab", { hasText: "条件別" }).click();
  const table = page.locator(".rbit-period .pct-table");
  await expect(table).toBeVisible({ timeout: 30000 });
  return table;
}

const rowValues = (table, label) =>
  table
    .locator("tbody tr", {
      has: table.page().locator("th", { hasText: label }),
    })
    .first()
    .locator("td")
    .evaluateAll((els) => els.map((e) => e.textContent.trim()));

test("直近5期が古い順に並び、勝率の右端は箱の前期と同じ", async ({ page }) => {
  const table = await openTable(page);
  await expect(table.locator("thead .pct-period")).toHaveCount(5);
  await expect(table.locator("tbody tr")).toHaveCount(6);
  expect(await rowValues(table, "勝率")).toEqual([
    "5.46",
    "5.72",
    "6.55",
    "5.75",
    "7.01",
  ]);
  await expect(page.locator(".rbit-period-values")).toContainText("勝率 7.01");
  await expect(table.locator("thead .pct-period").last()).toContainText(
    "25/11〜",
  );
});

test("375px で表がはみ出さない", async ({ page }) => {
  const table = await openTable(page);
  const over = await table.evaluate(
    (el) => el.parentElement.scrollWidth - el.parentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(1);
});
