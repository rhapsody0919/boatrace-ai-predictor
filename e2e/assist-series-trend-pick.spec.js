// 思考アシストの6艇の今節の得点率も推移の図の共通の操作（TrendLegend.jsx の TrendPickFrame）。押す前は案内の1行、
// キーで日を選ぶと縦の点線と、図の下の決まった枠に「日付 までの得点率」と6艇の値、Esc で案内に戻る
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

test.describe.configure({ timeout: 180_000 });

test("得点率の線は日を選ぶと図の下の枠に6艇の値を出す", async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: /^1号艇\s/ }).click();
  const dd = page.locator(".ta-deep dd.ta-series-trend");
  const frame = dd.locator(".tl-frame");
  await expect(frame).toBeVisible({ timeout: 60000 });
  await expect(dd.locator(".tl-pick-hint")).toHaveText("図を押すと、その時点の値が出る");

  await frame.focus();
  await page.keyboard.press("End");
  await expect(dd.locator(".tl-pick-label")).toContainText("までの得点率");
  await expect(dd.locator(".tl-pick-values li")).toHaveCount(6);
  await expect(dd.locator(".tl-pick-values li").first()).toHaveText(/^1(\d+\.\d{2}＊?|—|賞典除外|途中帰郷)$/);
  await expect(dd.locator(".tl-pick-line")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(dd.locator(".tl-pick-hint")).toBeVisible();
  await expect(dd.locator(".tl-pick-line")).toHaveCount(0);
});
