// 選手別展示タイム推移の表の注は、展示タイムの上下を「調子」と読ませず、会場で出方が違うことと
// 推移の点で会場を確かめられることを言う（T-27 の画面 #4220 のファン評価 P2、2026-12-04）。
// 推移は会場の違う走を1本の線にしているので、遅くなった＝調子を崩したとは言えない
import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

test.describe.configure({ timeout: 120_000 });

test("展示タイム推移の表の注は、会場で出方が違う旨を言い、調子を崩していると読ませない", async ({
  page,
}) => {
  await gotoAnalysisTabOnFixedDate(page, "extrend");
  await expect(page.locator(".motor-ranking-row").first()).toBeVisible({
    timeout: 15_000,
  });
  if (process.env.SHOT_DIR) await page.locator(".motor-condition-container .table-note").screenshot({ path: `${process.env.SHOT_DIR}/${process.env.SHOT_TAG}-extrend-note.png` });
  // 長い説明は表の下の1行＋「?」へ移した（オーナー 2026-12-23）。会場差の旨は「?」の中に残る
  const note = page.locator(".motor-condition-container .table-note");
  await expect(note).not.toContainText("調子を崩している");
  await note.locator(".term-hint__button").click();
  const hint = page.locator(".term-hint__popover");
  await expect(hint).toContainText("会場によって出方が違う");
  await expect(hint).not.toContainText("調子を崩している");
});
