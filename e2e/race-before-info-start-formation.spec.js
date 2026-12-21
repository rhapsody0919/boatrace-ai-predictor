// 直前情報タブに、スタート展示の進入と展示ST を結果タブと同じスタート隊形の絵で出す（オーナー 2026-12-15「公式と同じように」）。
// 表の「展示進入」「展示ST」の行は残す。並び・欠場・途中の扱いは verify-exhibition-start-formation.js が見る
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120000 });

// 録画のレース（児島 2026-09-21 12R）: 1・5号艇が展示で F、4号艇が F を除いて一番早い 0.03、6号艇が遅い 0.33
const RACE = "/race/2026-09-21-05-12?tab=beforeInfo";

for (const width of [375, 1440]) {
  test(`スタート展示の並びを表の前に絵で出し、表の行も残す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE, { waitUntil: "domcontentloaded" });
    const fig = page.locator("#race-before-info-tab .rbi-start-formation");
    await expect(fig).toBeVisible({ timeout: 60000 });
    await expect(fig.locator(".rr-formation-title")).toHaveText("スタート展示の並び（コース順）");
    const boats = fig.locator("g[data-boat]");
    await expect(boats).toHaveCount(6);
    expect(await boats.evaluateAll((es) => es.map((e) => e.dataset.course))).toEqual(["1", "2", "3", "4", "5", "6"]);
    await expect(fig.locator('g[data-boat="1"]')).toContainText("F.06");
    // 展示ST は金を付けない行なので「最速」の札も付けない。展示の F は本番の F とは別と書く
    await expect(fig).not.toContainText("最速");
    await expect(fig.locator(".rr-formation-caption")).toContainText("出走資格を失わない");
    await expect(fig.locator('g[data-boat="6"]')).toContainText("0.33");

    // 展示の表の上に置く（オーナー 2026-12-19「スタート展示の並びは表の上」。12/15 は表の後ろだった）
    const tableCard = page.locator("#race-before-info-tab .rbi-card:has(.drt-table)").first();
    const before = await tableCard.evaluate(
      (card, sel) => Boolean(card.compareDocumentPosition(document.querySelector(sel)) & Node.DOCUMENT_POSITION_PRECEDING),
      "#race-before-info-tab .rbi-start-formation",
    );
    expect(before).toBe(true);

    // 表の「展示進入」「展示ST」の行は外さない
    const labels = page.locator(".drt-table tbody tr .drt-label-cell");
    await expect(labels.filter({ hasText: /^展示進入/ })).toHaveCount(1);
    await expect(labels.filter({ hasText: /^展示ST/ })).toHaveCount(1);
  });
}
