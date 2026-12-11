// 思考アシストの部品の見出し（本番のスタートの形・もし{形}になったら・{X}号艇を軸にしたときの2着）の「?」が用語のシートを開き、
// 意味の次に「期間: 2019/04/01〜レースの前日」の1行を出すこと（M2、plan.md §14、取りまとめ 12/12）。ページ上の見出しには期間を書かない
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

const POOL = "期間: 2019/04/01〜レースの前日";

test.beforeEach(async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({ timeout: 30000 });
});

const lens = (page, name) =>
  page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name, exact: true }).click();

async function expectSheet(page, term) {
  await page.getByRole("button", { name: `${term}とは` }).first().click();
  const sheet = page.getByRole("dialog", { name: term });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".ta-gl-lead + p")).toHaveText(POOL);
  await expect(sheet.locator(".ta-list li").last()).toHaveText("過去の割合で、このレースの結果を約束するものではない");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

test("展開の「本番のスタートの形」と「もし{形}になったら」の「?」", async ({ page }) => {
  await lens(page, "展開");
  const shape = page.getByRole("heading", { name: /^本番のスタートの形/ });
  await expect(shape).toBeVisible({ timeout: 30000 });
  await expect(shape).not.toContainText("期間");
  // 形はスリットの並びの型で、決まり手（まくり 等）ではない（ファン評価 1周目 P1）
  await page.getByRole("button", { name: "スタートの形とは" }).click();
  await expect(page.getByRole("dialog", { name: "スタートの形" }).locator(".ta-gl-lead")).toContainText("スリット");
  await page.keyboard.press("Escape");
  await expectSheet(page, "スタートの形");
  await expect(page.getByRole("heading", { name: /^もし.+になったら/ }).first()).toBeVisible();
  await expectSheet(page, "その形になったときの出方");
});

test("相手の「{X}号艇を軸にしたときの2着」の「?」", async ({ page }) => {
  await lens(page, "相手");
  const head = page.getByRole("heading", { name: "1号艇を軸にしたときの2着" });
  await expect(head).toBeVisible({ timeout: 30000 });
  await expect(head).not.toContainText("期間");
  await expectSheet(page, "軸にしたときの2着");
});
