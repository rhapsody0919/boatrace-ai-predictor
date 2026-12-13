// 思考アシストの買い目の「万舟の割合」の「?」が用語のシートを開き、意味の次に「期間: 2019/4/1〜レースの前日」の1行を出すこと
// （M2、plan.md §14）。ページ上の見出しには期間を書かない。全国勝率・当地勝率・モーター2連率の期間は
// scripts/maintenance/verify-glossary-official-periods.js が見る
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

const POOL = "期間: 2019/4/1〜レースの前日";

test("買い目の「万舟の割合」の「?」は意味の次に期間の1行", async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  const tabs = page.getByRole("tablist", { name: "見方" });
  await expect(tabs).toBeVisible({ timeout: 30000 });
  await tabs.getByRole("tab", { name: "買い目", exact: true }).click();
  const head = page.getByRole("heading", { name: /^万舟の割合/ });
  await expect(head).toBeVisible({ timeout: 30000 });
  await expect(head).not.toContainText("期間");
  await page.getByRole("button", { name: "万舟とは" }).first().click();
  const sheet = page.getByRole("dialog", { name: "万舟" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".ta-gl-lead + p")).toHaveText(POOL);
});
