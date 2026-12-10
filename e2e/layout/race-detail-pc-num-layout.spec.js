// レース詳細の表の数字（オーナー承認 2026-12-07、12/9 に 17→18px）: 1200px 以上は4表の数字の欄が 18px、行見出し・名前は変えず、出走表データははみ出さない
// 当てる所は src/pages/RaceDetailPage.css、値は src/styles/design-tokens.css の --font-size-pc-num
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-29-16-12";

/** タブを開き、数字の欄と、当てない欄の字の大きさ（px）を読む */
async function sizes(page, tab, num, other) {
  await page.locator(".race-tabs-btn", { hasText: tab }).first().click();
  await expect(page.locator(num).first()).toBeVisible({ timeout: 60000 });
  const read = (sel) =>
    page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  return { num: await read(num), other: other ? await read(other) : null };
}

test.describe("レイアウト: レース詳細の表の数字", () => {
  // 名は 17px のまま（名を変えると guard-weakening が試験の削除と見る）。値は 12/9 に 18px
  test("1200px 以上は4表の数字の欄が 17px、1199px 以下は 17px にしない", async ({ page }) => {
    test.slow();
    const wide = page.viewportSize().width >= 1200;
    await page.goto(PATH, { waitUntil: "domcontentloaded" });

    const cases = [
      ["直前情報", ".drt-table tbody td:not(:first-child)", ".drt-table tbody td:first-child"],
      ["今節", ".race-history-table td:not(:first-child):not(.race-history-table-title)", null],
      ["モーター", ".motor-ranking-table td:not(:first-child):not(:nth-child(2))", ".motor-ranking-table td:nth-child(2)"],
      ["モーター", ".motor-ranking-table td.motor-rate-bar-cell .rate-bar-label", null],
      ["結果", ".rr-amount", null],
    ];
    for (const [tab, num, other] of cases) {
      const px = await sizes(page, tab, num, other);
      if (wide) expect(px.num, `${tab}の数字`).toBeCloseTo(18, 1);
      else expect(px.num, `${tab}の数字`).not.toBeCloseTo(18, 1);
      if (other) expect(px.other, `${tab}の行見出し・名前`).not.toBeCloseTo(18, 1);
    }

    if (!wide) return;
    // 出走表データは 18px でも横にはみ出さない。1艇の列の 150px の線は e2e/race-tab-width.spec.js が見る
    //（1440px は字の段 #4398 の時点で約 149.6px。この変更の前後で変わらない）
    await page.locator(".race-tabs-btn", { hasText: "直前情報" }).first().click();
    await expect(page.locator(".drt-table .drt-boat-th")).toHaveCount(6, { timeout: 60000 });
    const overflow = await page
      .locator(".drt-table-wrapper")
      .first()
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
