// この日の水面傾向の3つの数字の下に、この会場のふだん（会場×グレードの集計の全グレード合計）と母数を並べる。
// 期間と「過去の日はその日より後も含む」は「?」へ（plan.md §14、M2 結果、取りまとめ 12/12 の案A'）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09";

const ROWS = [
  { race_grade: "ippan", boat_number: 0, race_count: 800, wins: 0, top2: 0, top3: 0, technique_breakdown: { nige: 400 }, manshu_count: 79, payout_count: 790, payout_trio_sum: 790 * 5000 },
  { race_grade: "G1", boat_number: 0, race_count: 200, wins: 0, top2: 0, top3: 0, technique_breakdown: { nige: 100 }, manshu_count: 20, payout_count: 200, payout_trio_sum: 200 * 5000 },
  { race_grade: "ippan", boat_number: 1, race_count: 800, wins: 420, top2: 0, top3: 0, technique_breakdown: { nige: 400, sashi: 20 }, manshu_count: 0, payout_count: 0, payout_trio_sum: 0 },
  { race_grade: "G1", boat_number: 1, race_count: 200, wins: 105, top2: 0, top3: 0, technique_breakdown: { nige: 100, makuri: 5 }, manshu_count: 0, payout_count: 0, payout_trio_sum: 0 },
];

async function openResult(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.getByRole("tab", { name: "結果" }).click();
  await expect(page.locator(".vds-card")).toBeVisible({ timeout: 30000 });
}

test("3つの数字の下に、ふだんの値と母数が出て、「?」に期間と後の日を含む旨が出る", async ({ page }) => {
  await page.route("**/rest/v1/venue_grade_boat_stats*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ROWS) }),
  );
  await openResult(page);
  // 平均配当（3連単の払戻があるレースが母数）・万舟率（同）・1号艇の逃げ率（使えるレースが母数）
  await expect(page.getByTestId("vds-usual")).toHaveText([
    "ふだん ¥5,000 990レース中",
    "ふだん 10% 990レース中",
    "ふだん 50% 1,000レース中",
  ]);
  // 既存の見出し3つは数が変わらない
  await expect(page.locator(".vds-card .vds-stat-label")).toHaveCount(3);
  await page.locator(".vds-usual-legend .term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("2026/2/4〜前日まで（毎日23時に更新）");
  // 「数える」系は全画面で使わない（glossary.md、ファン評価 P1）
  await expect(pop).not.toContainText("数え");
  await expect(pop).toContainText("その日より後の日のレースも含みます");
});

test("ふだんの値が取れないときは失敗を出し、この日の値は出したままにする", async ({ page }) => {
  await page.route("**/rest/v1/venue_grade_boat_stats*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "boom" }) }),
  );
  await openResult(page);
  await expect(page.locator(".vds-card")).toContainText("この会場のふだんの値を取得できませんでした");
  await expect(page.locator(".vds-card .vds-stat-label")).toHaveCount(3);
  await expect(page.getByTestId("vds-usual")).toHaveCount(0);
});
