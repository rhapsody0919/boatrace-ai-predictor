// 分析ツール「風と1コースの1着率」のリードは、1コースがスタート時の一番内側の艇で1号艇とは限らないことを言い、旧称（イン逃げ率）を書かない
// （定義の統一 docs/design/definition-unify/inventory.md §3.2 の4・§3.3。en・ko・zh-TW も同じ意味の1文を足した）
import { test, expect } from "./fixtures.js";

test("風のタブのリードは1コースが1号艇とは限らないことを言う", async ({ page }) => {
  await page.goto("/winning-technique?tab=weather&venue_code=1", { waitUntil: "domcontentloaded" });
  const tab = page.getByTestId("weather-in-escape");
  await expect(tab).toContainText("1コースは、スタート時に一番内側にいる艇のことです", { timeout: 30000 });
  await expect(tab).toContainText("1号艇とは限りません");
  await expect(tab).not.toContainText("イン逃げ率");
});
