// 全国・全場の表のスリット隊形×コース（候補④ 段3、src/components/analysis/AllVenuesSlitCard.jsx）: 行は形を問わない＋7形で
// 隊形の絵つき、列は1〜6コース。期間・1号艇の級・率を切り替えると RPC get_slit_course_board を p_days・p_class で呼び直し、
// 偶然の幅を超えたセルだけ緑・赤の地と「形を問わない」との差、30R 未満は灰、0R は「—」、事実の一言を出す。値は page.route で差す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const c = (races, first, top2, top3) => ({ races, first, top2, top3 });
const BOARD = {
  window_from: "2026-09-05",
  window_to: "2026-12-03",
  days_expected: 90,
  days_counted: 90,
  days_inconsistent: 0,
  venue_days: 1900,
  rule_versions: [1],
  forms: [
    { form: "all", ...c(13350, [7343, 1869, 1602, 1335, 801, 400], [9612, 5073, 4406, 3738, 2403, 1469], [10680, 7343, 6942, 6408, 5340, 3337]) },
    { form: "flat", ...c(1896, [1043, 265, 228, 190, 114, 56], [1365, 720, 626, 531, 341, 209], [1517, 1043, 986, 910, 758, 474]) },
    // イン凹み: 1コースの1着が低い（41%）
    { form: "d1", ...c(1615, [662, 323, 194, 194, 129, 113], [869, 739, 549, 452, 307, 178], [1050, 920, 840, 780, 650, 600]) },
    // 横一線と同じ率の形（色なし）
    { form: "d2", ...c(1188, [653, 166, 143, 119, 71, 36], [855, 451, 392, 333, 214, 131], [950, 653, 618, 570, 475, 297]) },
    // 30R 未満
    { form: "dash", ...c(20, [5, 5, 4, 3, 2, 1], [9, 9, 8, 7, 4, 3], [12, 12, 12, 10, 8, 6]) },
  ],
};

async function serve(page, calls) {
  await page.route("**/rest/v1/rpc/get_slit_course_board*", (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ json: BOARD });
  });
  await page.route("**/rest/v1/outcome_distribution*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/venue_technique_period_stats*", (route) => route.fulfill({ json: [] }));
}

test("スリット隊形×コース: 形の行と絵、色と差、30R 未満と0R、切り替えで RPC を呼び直す", async ({ page }) => {
  const calls = [];
  await serve(page, calls);
  await page.goto("/winning-technique?tab=allvenues");
  const rows = page.locator(".avb-slit tbody tr");
  await expect(rows).toHaveCount(8, { timeout: 30_000 });
  expect(calls[0]).toEqual({ p_class: "all", p_days: 90 });
  await expect(page.locator("#avb-slit .avb-chip")).toContainText("全国・直近90日・1号艇の級 全て");
  await expect(rows.first()).toContainText("形を問わない");
  await expect(rows.first().locator("td").first()).toHaveText("55.0");
  // 7形の行は隊形の絵つき（形を問わないには無い）
  await expect(page.locator(".avb-slit tbody svg")).toHaveCount(7);
  const d1 = rows.filter({ hasText: "イン凹み" });
  await expect(d1.locator("td").first()).toHaveClass(/avb-slit-low/);
  await expect(d1.locator("td").first()).toContainText("41.0");
  await expect(d1.locator("td").first()).toContainText("−14.0");
  await expect(page.locator(".avb-slit-headline")).toContainText("イン凹みのとき1コースの1着率は 41.0%（形を問わない 55.0% より −14.0pt）");
  await expect(rows.filter({ hasText: "2コース凹み" }).locator("td.avb-slit-low, td.avb-slit-high")).toHaveCount(0);
  await expect(rows.filter({ hasText: "ダッシュ勢先行" }).locator("td").first()).toHaveClass(/avb-slit-few/);
  await expect(rows.filter({ hasText: "内3艇そろう" }).locator("td").first()).toHaveText("—");
  await expect(rows.filter({ hasText: "内3艇そろう" })).toContainText("該当なし（0R）");
  // 切り替えの段は何を切り替えるかの札を画面に出す（「A1」が1号艇の級だと読める）
  await expect(page.locator(".avb-slit-toggle-label")).toHaveText(["期間", "1号艇の級", "率"]);

  await page.getByRole("button", { name: "B級" }).click();
  await page.getByRole("button", { name: "全期間" }).click();
  await expect.poll(() => calls.at(-1)).toEqual({ p_class: "B", p_days: null });
  await expect(page.locator("#avb-slit .avb-chip")).toContainText("全国・全期間・1号艇の級 B級");
  // 率の切り替えは呼び直さない（同じ件数から出す）
  const n = calls.length;
  await page.getByRole("button", { name: "2着以内" }).click();
  await expect(rows.first().locator("td").first()).toHaveText("72.0");
  expect(calls.length).toBe(n);
});
