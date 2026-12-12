// 結果タブの「振り返り」に、比べた相手（条件）と期間の注を、予想の結果の注と同じ文で添える（M2 結果、12/12）
import { test, expect } from "./fixtures.js";

const RACE_ID = "2026-10-09-20-09";

function row(i) {
  return {
    race_id: `2025-0${i + 1}-01-01-0${i + 1}`,
    race_date: `2025-0${i + 1}-01`,
    rank1: 1,
    rank2: 2 + (i % 4),
    rank3: 6,
    winning_technique: "逃げ",
    course_by_boat: [1, 2, 3, 4, 5, 6],
    st_by_course: [0.1, 0.12, 0.14, 0.16, 0.18, 0.2],
    payout_3tan: 500 + i * 100,
  };
}

test("振り返りの下に、集めたレースの条件と期間（全国、期間）が出る", async ({ page }) => {
  const rows = Array.from({ length: 5 }, (_, i) => row(i));
  await page.route("**/api/analogy/layer/**", (route) => {
    const raceId = route.request().url().match(/\/api\/analogy\/layer\/([^/?]+)/)?.[1];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "ok",
        race_id: raceId,
        run_id: "run-1",
        conditions: { b1_class: "A1", gap_band: "0.21-0.40", top_boat: 1, round: null, grade_g1plus: false },
        n_total: rows.length,
        n_returned: rows.length,
        pool_from: "2024-03-01",
        pool_cutoff: "2026-10-12",
        rows,
      }),
    });
  });
  await page.goto(`/race/${RACE_ID}`);
  await page.getByRole("tab", { name: "結果" }).click();
  const review = page.getByTestId("past-rate-review");
  await expect(review).toBeVisible({ timeout: 30000 });
  const note = review.locator("li .prc-note");
  await expect(note).toContainText(/^集めたレース: .+（全国、.+）$/);
  // 期間は年月の途中で折り返さない（1440px の右の列で「2026-」と「10」に割れていた、visual-designer P2）
  await expect(note.locator(".prc-nowrap")).toHaveCSS("white-space", "nowrap");
});
