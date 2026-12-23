import { test, expect } from "./fixtures.js";

/**
 * 期ごとの推移の右端に、当サイトの記録から集計した半年を足すこと（オーナー 2026-12-23「今期を含む推移も、点線で」）。
 * - 公式が直前の半年（11/1 の前の 5/1〜10/31）をまだ取り込んでいないときは、その半年と今期の2つの点線の段を出す
 * - 見出しの行に今期は「前日まで」（集計は毎晩。録画の時計 12/5 なら 12/4）と走数、前の期は「公式の値の反映待ち」を書く
 * - 図の下は1行で、長い説明は「?」へ移した
 * 公式の期別成績は見本の行（racer_id 3941 の5期、最後が 2026-04-30 まで）、racer_term_stats は見本の件数を返す
 */
const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const PERIODS = [[2024, 2, "2023-11-01", "2024-04-30"], [2025, 1, "2024-05-01", "2024-10-31"], [2025, 2, "2024-11-01", "2025-04-30"], [2026, 1, "2025-05-01", "2025-10-31"], [2026, 2, "2025-11-01", "2026-04-30"]];
const periodRows = PERIODS.map(([y, no, from, to], i) => ({
  racer_id: 3941, period_year: y, period_no: no, calc_from: from, calc_to: to, win_rate: 7 + i * 0.1, top2_rate: 50 + i, avg_st: 0.15, starts: 100, finals: 1, wins: 0, grade: "A1",
  first_count: 20, second_count: 15, c1_p3: 5, c2_p3: 5, c3_p3: 5, c4_p3: 5, c5_p3: 5, c6_p3: 5,
}));
// 今期（20走）と前の期（30走）は、値も走数も違う見本（同じ集計を2回出していないことを確かめる）
const TERM = [{ race_grade: "ippan", is_final: false, p1: 7, p2: 4, p3: 3, p4: 2, p5: 2, p6: 2, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0 }];
const TERM_PREV = [{ race_grade: "ippan", is_final: false, p1: 12, p2: 8, p3: 4, p4: 3, p5: 2, p6: 1, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0 }];

test("公式が直前の半年を取り込む前は、その半年と今期を点線で並べ、長い説明は「?」へ", async ({ page }) => {
  test.setTimeout(120000);
  await page.route("**/rest/v1/racer_period_stats*", (route) => json(route, periodRows));
  // 取得は期の初日（term_start）ごと。前の期は 2026-05-01、今期は 2026-11-01
  await page.route("**/rest/v1/racer_term_stats?*", (route) =>
    json(route, route.request().url().includes("term_start=eq.2026-05-01") ? TERM_PREV : TERM));
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "racer.periodTrend", params: { racerId: 3941 } }] }));
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [3941], venues: [] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part").first();
  await expect(part.getByTestId("rps-mid")).toHaveCount(2, { timeout: 90000 });
  const lines = part.getByTestId("rps-mid-value");
  await expect(lines.nth(0)).toContainText(/^前の期（26年5月〜10月、公式の値の反映待ち）: 勝率 7\.50（30走）/);
  await expect(lines.nth(1)).toContainText(/^今期（26年11月〜\d{1,2}\/\d{1,2}まで）: 勝率 6\.70（20走）/);
  // 図の下は1行（「1本の段が半年分の成績…」の長い文を出しっぱなしにしない）＋「?」
  const note = part.locator(".racer-official-note");
  await expect(note).toContainText("右端の点線は当サイトの記録からの集計で、公式の値ではありません。");
  await expect(note).not.toContainText("1本の段が半年分");
  await expect(note.getByRole("button")).toBeVisible();
});
