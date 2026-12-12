// この日の水面傾向の3つの数字に、この日の母数「Nレース中」を値の下に出し、30レース未満の値は灰の字にする
// （number-wording.md 8・9行目、plan.md §14、取りまとめ 12/12「このレーンで直す」）
import { test, expect } from "./fixtures.js";

// 録画のある 2026/10/9 若松の結果タブ（確定12レース）
const RACE = "/race/2026-10-09-20-09";

test("この日の値の下に母数が出て、30レース未満の値は灰の字になる", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.getByRole("tab", { name: "結果" }).click();
  const card = page.locator(".vds-card");
  await expect(card).toBeVisible({ timeout: 30000 });
  const counts = card.getByTestId("vds-day-n");
  await expect(counts).toHaveCount(3);
  // 1号艇の逃げ率は使えるレース（12）が母数
  await expect(counts.nth(2)).toHaveText("12レース中");
  const value = card.locator(".vds-stat-value").nth(2);
  const muted = await value.evaluate(
    (el) => getComputedStyle(el).getPropertyValue("--text-muted").trim() !== "" &&
      getComputedStyle(el).color === getComputedStyle(el.closest(".vds-card").querySelector(".vds-stat-day-n")).color,
  );
  expect(muted).toBe(true);
});
