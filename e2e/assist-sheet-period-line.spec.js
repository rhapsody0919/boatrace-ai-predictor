// 思考アシストの堅い？荒れる？のシートとセオリーカードは、件数の札の下に「期間: 2019/4/1〜レースの前日」を1行で出す
// （M2。シートは押して開く説明の面なので「?」の中と同じ扱い、取りまとめ 12/12）。ページ上の見出し・図の下には期間を書かない
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

const POOL = "期間: 2019/4/1〜レースの前日";

test.beforeEach(async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({ timeout: 30000 });
});

test("堅い？荒れる？のシートは件数の表の下に期間の1行", async ({ page }) => {
  await expect(page.locator(".ta-page")).not.toContainText("期間:");
  await page.getByRole("button", { name: "堅い？荒れる？の材料" }).click();
  const sheet = page.getByRole("dialog", { name: "このレースは堅い？荒れる？" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("rough-sheet-period")).toHaveText(POOL);
  await expect(sheet.locator("p", { hasText: /^期間: / })).toHaveCount(1);
});

test("セオリーカードは実測の件数の札の下に期間の1行（実測の無いカードには出さない）", async ({ page }) => {
  await page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name: "展開", exact: true }).click();
  // 入口の名前は「{セオリーの名前}の過去レースの傾向」（SheetButtons.jsx の TheoryButton）。
  // 「もし{形}になったら」の「傾向 ›」はスタートの形の実測のカード（TC-S）
  await page
    .getByRole("button", {
      name: /^(横一線|内3艇そろう|2コース凹み|カド受け凹み|カド一撃|イン凹み|ダッシュ勢先行)の過去レースの傾向$/,
    })
    .first()
    .click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  // 件数の札（ta-scopechip）を持つ凡例の行のすぐ次
  await expect(sheet.locator(".ta-legend + p")).toHaveText(POOL);
  await expect(sheet.locator("p", { hasText: /^期間: / })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  // 準優勝戦・優勝戦のスタートのカードは実測が「準備中」なので、期間の行を出さない
  // 入口の名前は今日のラウンド（準優勝戦）、シートの題は「準優勝戦・優勝戦のスタート」
  await page.getByRole("button", { name: /^(準優勝戦|優勝戦)のスタートの過去レースの傾向$/ }).first().click();
  const prep = page.getByRole("dialog", { name: "準優勝戦・優勝戦のスタート" });
  await expect(prep).toBeVisible();
  await expect(prep.locator("p", { hasText: /^期間: / })).toHaveCount(0);
});
