// 基本情報の期別の箱の見出し「出走表の値（全国）」と、「公式」の「?」に、公式の出走表に出走数が載らない旨と窓を書く
// （M2、plan.md §14。窓は「?」の集計期間の1行、走数は載らない旨を読み方に）。若松9R 2026-10-09 の1号艇（録画）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

const RACE = "/race/2026-10-09-20-09";

test("期別の箱の見出しの「?」に、窓と出走数が載らない旨が出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, { timeout: 30000 });
  await page.locator(".rbit-bar-row").first().click();
  await page.locator(".rbit-expanded-tab", { hasText: "条件別" }).click();
  const head = page.locator(".rbit-period-head");
  await expect(head.locator(".rbit-period-heading")).toHaveText("出走表の値（全国）");
  await head.locator(".term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover.locator(".term-hint__period")).toContainText(
    "節の初日の月を含む6か月（その月の5か月前の1日から今節の前まで）",
  );
  await expect(popover).toContainText("出走数は載らないため、出走数は出せません");
});

test("「公式」の「?」に、公式の値に走数が付かない旨が出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bars")).toBeVisible({ timeout: 30000 });
  await page.locator(".rbit-period-details summary").click();
  await page.locator(".rbit-period-details .term-hint__button").first().click();
  await expect(page.locator(".term-hint__popover")).toContainText(
    "棒に走数は付きません",
  );
});
