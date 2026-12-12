import { test, expect } from "./fixtures.js";

// 基本情報の「公式」の「?」の頭に、出走表の勝率・2連率・3連率の集計期間を出す（plan.md §14 案B）。
// 出走表の率の窓は公式の期でなく節の初日で決まる（全国は初日の月を含む6か月、当地は2年前の1月1日から。
// 公式「本サイトについて」、src/pure/racecardRateWindow.js）。若松9R 2026-10-09 は10月に始まった節
const RACE = "/race/2026-10-09-20-09";

test("「公式」の「?」に、出走表の率の集計期間（全国は5月1日から、当地は2年前の1月1日から）が出る", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bars")).toBeVisible({ timeout: 30000 });
  await page.locator(".rbit-period-details summary").click();
  await page.locator(".rbit-period-details .term-hint__button").first().click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover.locator(".term-hint__period")).toContainText(
    "勝率・2連率・3連率 全国 2026/5/1〜節の前日、当地 2024/1/1〜前検日の前日（今節を含まない）／平均ST 2025/11/1〜2026/4/30",
  );
  // 平均ST の公式の期の文は本文にもそのまま残る（basic-info-official-period.spec.js と同じ）
  await expect(popover).toContainText("2025/11/1〜2026/4/30 の成績");
});
