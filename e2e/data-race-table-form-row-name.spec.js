// データ出走表の「調子（勝率Δ）」の行は「勝率の変化」（狭い幅は「勝率変化」）と呼び、「?」の題もそろえる。
// 決まり手型の「?」には期間（過去90日）を書く（オーナー 2026-11-30 の行名の決定、G1 束6 ④b）
import { test, expect } from "./fixtures.js";

// data-race-table-period-notes と同じレース（録画あり）
const RACE = "/race/2026-09-27-02-11";

async function open(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: 30000 });
}

const rowByFull = (page, label) =>
  page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-full", { hasText: new RegExp(`^${label}$`) }) })
    .first();

for (const [width, visible] of [
  [375, ".drt-label-short"],
  [1440, ".drt-label-full"],
]) {
  test(`${width}px: 行名は「勝率の変化」で「調子」を使わない`, async ({ page }) => {
    await open(page, width);
    const row = rowByFull(page, "勝率の変化");
    await expect(row).toBeVisible();
    await expect(row.locator(visible)).toHaveText(width === 375 ? "勝率変化" : "勝率の変化");
    const labels = await page.locator(".drt-table .drt-label-full, .drt-table .drt-label-short").allTextContents();
    expect(labels.filter((l) => l.includes("調子"))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("勝率の変化の「?」の題と、決まり手型の「?」の期間", async ({ page }) => {
  await open(page, 1440);
  const popover = page.locator(".term-hint__popover");

  const form = rowByFull(page, "勝率の変化").locator(".term-hint__button");
  await form.click();
  await expect(popover).toContainText("勝率の変化とは");
  await expect(popover).toContainText("約90日前の全国勝率");
  await form.click();
  await expect(popover).toHaveCount(0);

  const tech = rowByFull(page, "決まり手型").locator(".term-hint__button");
  await tech.click();
  await expect(popover).toContainText("過去90日");
  await expect(popover).not.toContainText("得意");
  await tech.click();
  await expect(popover).toHaveCount(0);

  // 平均ST（公式）の「?」も、もう無い行名「選手調子」を指さない（ファン評価 2026-12-01 の P2）
  const avgSt = rowByFull(page, "平均ST").locator(".term-hint__button");
  await avgSt.click();
  await expect(popover).toContainText("全国勝率は出走表の値");
  await expect(popover).not.toContainText("選手調子");
});
