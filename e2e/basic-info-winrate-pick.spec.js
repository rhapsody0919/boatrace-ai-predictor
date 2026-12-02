import { test, expect } from "./fixtures.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

// 勝率の期ごとの段も推移の図の共通の操作（TrendLegend.jsx の TrendPickFrame）。押す前は案内の1行、
// キーで期を選ぶと図の下の決まった枠に「期＋勝率」と各艇の値、Esc で案内に戻る
test.describe.configure({ timeout: 120_000 });

const RACE = "/race/2026-09-21-02-05";

// 期別成績は録画に依らず作る（全員が直近の期まで記録あり）
async function routePeriods(page) {
  const ps = periodsEndedBefore("2026-09-21", 6);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1")) return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "").split(",").map(Number);
    const rows = ids.flatMap((id, n) =>
      ps.map((p, k) => ({
        racer_id: id,
        period_year: p.periodYear,
        period_no: p.periodNo,
        calc_from: p.calcFrom,
        calc_to: p.calcTo,
        win_rate: 4 + n * 0.5 + k * 0.1,
        top2_rate: 40,
        avg_st: 0.18,
        starts: 100,
        finals: 1,
        wins: 0,
        grade: "A2",
      })),
    );
    return route.fulfill({ json: rows });
  });
}

test("勝率の段は期を選ぶと図の下の枠に各艇の勝率を出す", async ({ page }) => {
  await routePeriods(page);
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const head = page.locator(".race-basic-info-tab .trc-head");
  await expect(head.locator(".trc-title")).toHaveText("勝率の今の値", { timeout: 30000 });
  await head.locator(".trc-tab", { hasText: "推移" }).click();
  await expect(head.locator(".trc-title")).toHaveText("勝率の推移（公式の期ごと）");

  const tab = page.locator(".race-basic-info-tab");
  const frame = tab.locator(".tl-frame");
  await expect(frame).toHaveAttribute("aria-label", "勝率の推移（公式の期ごと）", { timeout: 30000 });
  await expect(tab.locator(".tl-pick-hint")).toHaveText("図を押すと、その時点の値");

  await frame.focus();
  await page.keyboard.press("End");
  await expect(tab.locator(".tl-pick-label")).toContainText("勝率");
  await expect(tab.locator(".tl-pick-label")).toContainText("〜");
  await expect(tab.locator(".tl-pick-values li").first()).toHaveText(/^\d(\d\.\d{2}|—)$/);
  await expect(tab.locator(".tl-pick-line")).toHaveCount(1);

  // 前の期へ動かすと、太字の期の札も押した期へ移る（押した期と太字の期を食い違わせない）
  await page.keyboard.press("ArrowLeft");
  const bold = await tab.locator("text.trc-latest").first().textContent();
  await expect(tab.locator(".tl-pick-label")).toContainText(bold);

  await page.keyboard.press("Escape");
  await expect(tab.locator(".tl-pick-hint")).toBeVisible();
  await expect(tab.locator(".tl-pick-line")).toHaveCount(0);
});
