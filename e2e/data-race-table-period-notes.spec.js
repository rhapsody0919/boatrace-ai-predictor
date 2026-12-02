// データ出走表の期間・出所は表の下の長い注記でなく行の名前の下の札に出し、説明は「?」の中へ、
// 表の直下には「結果を保証しない」の断りだけを残す（plan.md §14、オーナー 2026-11-30、G1 束6 ④）
import { test, expect } from "./fixtures.js";

// race-detail-local-diff と同じレース（録画あり）
const RACE = "/race/2026-09-27-02-11";

const rowOf = (page, label) =>
  page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-full", { hasText: new RegExp(`^${label}$`) }) })
    .first();

async function open(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: 30000 });
}

for (const width of [375, 1440]) {
  test(`行の名前の下に期間・出所の札、表の下は断り1行だけ ${width}px`, async ({ page }) => {
    await open(page, width);
    // 期間はコードと SQL で確かめた値（調子＝今と約90日前の全国勝率の差、ST安定度・決まり手型＝過去90日、回収率＝過去180日）
    const expected = {
      "級別・勝率": "公式",
      当地勝率: "公式",
      全国2連率: "公式",
      "勝率の変化": "90日前との差",
      ST安定度: "過去90日",
      決まり手型: "過去90日",
      単勝回収率: "過去180日",
    };
    for (const [label, note] of Object.entries(expected)) {
      await expect(rowOf(page, label).locator(".drt-label-note"), label).toHaveText(note);
    }
    // モーターの札は、名から期間が消える狭い幅だけ。終わったレースは公式の値なので名は「モーター2連率（公式・節の時点）」、
    // 札は「公式」（定義の統一 §1.3。当日のレースは名「（過去90日）」・札「過去90日」で verify-motor-row-source-name.js が見る）
    const motorNote = rowOf(page, "モーター2連率（公式・節の時点）").locator(".drt-label-note--narrow");
    if (width === 375) await expect(motorNote).toHaveText("公式");
    else await expect(motorNote).toBeHidden();

    // 表の下は断りだけ。出所と期間を並べた長い注記・当地の差の注記・副題は出さない
    const table = page.locator("#data-race-table");
    await expect(table.locator(".drt-note")).toHaveText(["参考値であり、結果を保証するものではありません"]);
    await expect(table).not.toContainText("そのほかの分析データは過去90日間");
    await expect(table).not.toContainText("行ラベルをタップすると");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("見出しの「?」に出所の区別・金の枠の意味・行の操作を入れる", async ({ page }) => {
  await open(page, 375);
  const title = page.locator(".drt-title");
  await title.locator(".term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("公式の出走表の値");
  await expect(popover).toContainText("当社が過去の成績から出した値");
  await expect(popover).toContainText("金の枠は、その行で6艇の中の最も良い値です");
  await expect(popover).toContainText("押すと詳しい分析のページへ移ります");
  await title.locator(".term-hint__button").click();
  await expect(popover).toHaveCount(0);
});
