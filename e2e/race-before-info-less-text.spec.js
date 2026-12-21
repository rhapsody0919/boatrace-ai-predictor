// 直前情報タブの展示情報の表の下に、集計期間の注（💡）と金の枠・⚠の凡例の段落を置かず、表の見出しの「?」の中へ移す。金の意味の1行だけ残す
// （plan.md §14、オーナー 2026-12-15「直前情報タブで、文字が多い」）。情報は消さず、出典の箱は残す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120000 });

for (const width of [375, 1440]) {
  test(`表の下に集計期間と金の凡例の段落を置かず、見出しの「?」で読める ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/race/2026-10-14-22-12?tab=beforeInfo", { waitUntil: "domcontentloaded" });
    const tab = page.locator(".race-before-info-tab");
    await expect(tab.locator(".drt-table tbody tr").first()).toBeVisible({ timeout: 60000 });
    await expect(tab.locator('[data-testid="rbi-source"]')).toBeVisible();

    const notes = tab.locator(".rbi-note");
    await expect(notes.filter({ hasText: "金の枠は6艇の中で最も良い値" })).toHaveCount(0);
    await expect(notes.filter({ hasText: "モーター使用開始後（今節）の推移" })).toHaveCount(0);

    // 金の枠の意味は1行だけ残す（ファン評価 2026-12-15）。言い方は /my の出走表の凡例とそろえる（取りまとめ 2026-12-19）
    await expect(tab.getByTestId("rbi-best-legend-line")).toHaveText("金の枠＝1着との関係を確かめた行で6艇の最も良い値（付かない行の理由は「展示情報」の「?」）");

    await tab.locator(".rbi-heading", { hasText: "展示情報" }).locator(".term-hint__button").click();
    const pop = page.locator(".term-hint__popover");
    await expect(pop).toContainText("集計期間");
    await expect(pop).toContainText("展示タイム1位勝率とこの枠からの進入コースは2025年12月以降");
    await expect(pop).toContainText("⚠は件数が少ない（6件未満）参考値");
  });
}
