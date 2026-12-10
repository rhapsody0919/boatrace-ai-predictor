// 思考アシストの用語のシート（部品の「?」）の意味の次に「期間: …」の1行を出す（plan.md §14 の「?」として扱う、
// R-206 と同じ形、取りまとめ 12/10）。過去レースの割合を読む用語で見る（差がつく材料・会場に絞った級の並び）
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

const URL_ = `/race/${THINKING_ASSIST_RACE}/assist`;
const POOL = "期間: 2019/4/1〜レースの前日";

async function sheetPeriod(page, term) {
  await page.getByRole("button", { name: `${term}とは` }).first().click();
  const sheet = page.getByRole("dialog", { name: term });
  await expect(sheet).toBeVisible();
  // 意味（ta-gl-lead）のすぐ次の段落
  const next = sheet.locator(".ta-gl-lead + p");
  return (await next.textContent()).trim();
}

test.beforeEach(async ({ page }) => {
  await routeThinkingAssistV16(page, {
    overrides: {
      // 会場に絞った級の並び（徳山）の用語を出す（thinking-assist-states.spec.js の BOA-839 と同じ）
      facts: (body) => {
        body.facts["VC:18:2-2-2-0:1B1"].n = 300;
        return body;
      },
    },
  });
  await page.goto(URL_);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({ timeout: 20000 });
});

test("差がつく材料のシートは意味の次に期間の1行", async ({ page }) => {
  // 1号艇の差がつく材料を開いた中の「?」（thinking-assist-states.spec.js の差がつく材料の入口と同じ）
  await page.getByRole("button", { name: /^1号艇の(差がつく材料 \d+項目|全部の材料)/ }).click();
  const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
  await region.getByRole("button", { name: "差がつく材料とは" }).click();
  const sheet = page.getByRole("dialog", { name: "差がつく材料" });
  await expect(sheet).toBeVisible();
  expect((await sheet.locator(".ta-gl-lead + p").textContent()).trim()).toBe(POOL);
});

test("会場に絞った級の並びのシートも意味の次に期間の1行", async ({ page }) => {
  expect(await sheetPeriod(page, "徳山・級の並びが同じ")).toBe(POOL);
});
