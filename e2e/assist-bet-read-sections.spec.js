// 思考アシストの買い目レンズの「万舟の割合」と「類似レースでよく出た3連単」を別のファイル（BetManshu.jsx・BetSimTop.jsx）へ分けても、
// 見出し・順・中身が変わらないこと。件数は「63件中7件」の形（n/N は日付に読める、number-wording.md）（/my のレースボードの部品に使う前の分け。例のレースは thinking-assist-fixture.js の 2026-10-06 徳山10R、類似レース63件）
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

test("買い目レンズに万舟の割合 → よく出た3連単の順で箱が並び、3連単の表は件数（63件中n件）・オッズ・人気の4列", async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name: "買い目", exact: true }).click({ timeout: 20000 });
  const heads = page.locator(".ta-box h3.ta-h3-row");
  const manshu = heads.filter({ hasText: "万舟の割合（3連単1万円以上）" });
  const simTop = heads.filter({ hasText: /類似レース63件.*でよく出た3連単/ });
  await expect(manshu).toBeVisible({ timeout: 20000 });
  await expect(simTop).toBeVisible();
  const texts = await heads.allTextContents();
  expect(texts.findIndex((t) => t.includes("万舟の割合"))).toBeLessThan(texts.findIndex((t) => t.includes("よく出た3連単")));
  // 万舟の箱: 凡例の注・同じ級の並びの棒（全国の括弧つき）
  const manshuBox = manshu.locator("xpath=ancestor::section[1]");
  await expect(manshuBox.locator(".ta-note").first()).toContainText("点線");
  await expect(manshuBox.locator(".ta-bar-label").first()).toContainText(/（全国 \d+%）/);
  // 3連単の箱: 注と表
  const simBox = simTop.locator("xpath=ancestor::section[1]");
  await expect(simBox.locator(".ta-note")).toContainText("件数は類似レース63件のうち");
  const rows = simBox.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(rows.first().locator("td")).toHaveCount(4);
  await expect(rows.first().locator("td").nth(1)).toHaveText(/^63件中\d+件$/);
});
