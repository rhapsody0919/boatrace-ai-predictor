// 基本情報の条件別の箱は、出走表の値（全国）と直近2年の優出・優勝だけ。前期の値は下の直近5期の表に任せ、
// 前期との差と、その赤・緑（偶然の幅を見ていなかった）は出さない（オーナー 2026-11-29 案A）。
// 若松9R 2026-10-09 の1号艇（録画）: 出走表の勝率 6.53・2連対率 49.5%、前期の勝率 7.01（表の右端）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

const RACE = "2026-10-09-20-09";

async function openBox(page) {
  await page.goto(`/race/${RACE}`);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, {
    timeout: 30000,
  });
  await page.locator(".rbit-bar-row").first().click();
  await page.locator(".rbit-expanded-tab", { hasText: "条件別" }).click();
  const box = page.locator(".rbit-period");
  await expect(box.locator(".pct-table")).toBeVisible({ timeout: 30000 });
  return box;
}

test("箱は出走表の値だけを出し、前期の値と差は表に任せる", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const box = await openBox(page);
  await expect(box.locator(".rbit-period-heading")).toHaveText(
    "出走表の値（全国）",
  );
  await expect(box.locator(".rbit-period-values")).toHaveText(
    /^勝率 6\.53\s*2連対率 49\.5%$/,
  );
  // 前期との差（「前期から−0.48」）と、その赤・緑は出さない
  await expect(box).not.toContainText("前期から");
  await expect(box.locator(".ind-good, .ind-bad")).toHaveCount(0);
  // 前期の値は表の右端の列にだけ出る
  await expect(box.locator(".rbit-period-values")).not.toContainText("7.01");
  await expect(
    box.locator(".pct-table tbody tr").first().locator("td").last(),
  ).toHaveText("7.01");
});
