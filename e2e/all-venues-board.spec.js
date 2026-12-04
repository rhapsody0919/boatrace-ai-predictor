// 分析ツールの「全国・全場の表」タブ（候補④、docs/design/wt-all-venues-board/spec.md）: 全国の行を先頭に24会場を
// 場コード順で並べ、出目は 1-2-3 の率と上位2つ、決まり手は公式の順の列。書き直しの途中・止まった会場は全国から外して
// 「N会場の合計（…を除く）」と札の会場数を実数で出す。会場名はその会場を選んだ隣のタブへ。値は page.route で差す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const NOW = "2026-12-04T03:30:00+00:00";
const COMBOS = [["1-2-3", 60], ["1-2-4", 30], ["1-3-2", 20], ["2-1-3", 10]];
const outcomeRows = [];
for (let v = 1; v <= 24; v += 1) {
  for (const [c, k] of COMBOS) {
    const [a, b, d] = c.split("-").map(Number);
    // 20（若松）は 9/1 で止まっている会場
    const at = v === 20 ? "2026-09-01T03:30:00+00:00" : NOW;
    outcomeRows.push({ venue_code: v, first_boat: a, second_boat: b, third_boat: d, count_90days: k, total_races: 120, last_updated: at });
  }
}
const techniqueRows = [];
for (let v = 1; v <= 24; v += 1) {
  const counts = { 逃げ: 330, まくり: 70, 差し: 70, まくり差し: 70, 抜き: 55, 恵まれ: 5 };
  // 18（徳山）は件数の和が total と合わない（書き直しの途中）
  const total = v === 18 ? 999 : 600;
  for (const [t, k] of Object.entries(counts)) {
    techniqueRows.push({ venue_code: v, winning_technique: t, race_count: k, total_races: total, period_to: "2026-12-03" });
  }
}

async function serve(page) {
  await page.route("**/rest/v1/outcome_distribution*", (route) => {
    const range = route.request().headers()["range"];
    const [from, to] = range ? range.split("-").map(Number) : [0, 999];
    return route.fulfill({ json: outcomeRows.slice(from, to + 1) });
  });
  await page.route("**/rest/v1/venue_technique_period_stats*", (route) => route.fulfill({ json: techniqueRows }));
}

test("全国・全場の表: 全国の行と24会場、外した会場、決まり手の列の順、会場名から隣のタブへ", async ({ page }) => {
  await serve(page);
  await page.goto("/winning-technique?tab=allvenues&venue_code=4");
  const outcome = page.locator(".avb-outcome tbody tr");
  await expect(outcome).toHaveCount(25, { timeout: 30_000 });
  // 全国は止まった若松を除く23会場: 1-2-3 は 60÷120
  await expect(outcome.first()).toContainText("全国");
  await expect(outcome.first()).toContainText("23会場の合計（若松を除く）");
  await expect(outcome.first().locator("td").first()).toHaveText("50.0%");
  await expect(page.locator("#avb-outcome .avb-chip")).toContainText("直近90日・23会場");
  await expect(outcome.nth(20)).toContainText("9/1で止まっている");
  await expect(outcome.nth(4)).toHaveClass(/avb-selected/);

  const technique = page.locator(".avb-technique");
  await expect(technique.locator("thead th")).toHaveText(["会場", "逃げ", "まくり", "差し", "まくり差し", "抜き", "恵まれ"]);
  await expect(technique.locator("tbody tr").first()).toContainText("23会場の合計（徳山を除く）");
  await expect(technique.locator("tbody tr").nth(18)).toContainText("集計の途中");

  await outcome.nth(2).locator("a").click();
  await expect(page).toHaveURL(/[?&]tab=outcome&venue_code=2(&|$)/);
});
