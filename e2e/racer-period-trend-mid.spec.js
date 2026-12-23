import { test, expect } from "./fixtures.js";

/**
 * 選手ページの期ごとの推移の図の右端に、集計中の期（5/1・11/1 から今日まで）を点線の段で出すこと
 * （オーナー 2026-12-02「期の途中のデータも集計して公式以上の価値に」）。
 * - 値は racer_term_stats の件数から公式と同じ数え方で出す（ここではスタブ: 一般戦の15走、1着2・2着3・3着1）
 * - 1着率なら 2/15＝13.3%、平均ST は件数の表に無いので段の値を出さず、注に書く
 * - 読みに失敗しても図は出し、段の代わりに1行で知らせる（「データなし」に化けさせない）
 * 録画の再生で 3941。期別の行は録画、racer_term_stats だけスタブ
 */

const TERM_ROWS = [
  { race_grade: "ippan", is_final: false, p1: 2, p2: 3, p3: 1, p4: 4, p5: 1, p6: 4, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0 },
];

const chartOf = (page) =>
  page.locator(".racer-stat-chart", { has: page.locator(".racer-official-chart") });

test("今期の途中を右端の点線の段で出し、1着率は件数から、平均ST は出さない", async ({ page }) => {
  await page.route("**/rest/v1/racer_term_stats?*", (route) => route.fulfill({ json: TERM_ROWS }));
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/racer/3941");
  const chart = chartOf(page);
  await expect(chart.getByTestId("rps-mid")).toBeAttached({ timeout: 30000 });
  await expect(chart.getByTestId("rps-mid")).toContainText("今期");  // 狭い幅は「今期」、広い幅は「今期（途中）」
  // 長い説明は「?」へ移した（図の下は1行）
  await expect(chart.locator(".racer-official-note")).toContainText("右端の点線は当サイトの記録からの集計で、公式の値ではありません");
  // 走数の少ない値は灰の字で「（N走）」を添える
  // 値は図の上の1行（図の中に札を置くと公式の段に重なった）
  await expect(chart.getByTestId("rps-mid-value")).toContainText(/^今期（\d{2}年\d{1,2}月〜\d{1,2}\/\d{1,2}まで）: 勝率 4\.80（15走）/);
  // 4.80 は公式の期で決めた縦軸の外（3941 は 6〜10）なので、破線を端に置いたと断る
  await expect(chart.getByTestId("rps-mid-value")).toContainText("図の範囲の外なので、点線は端に置いています");

  await chart.locator('button[data-metric="firstRate"]').click();
  await expect(chart.getByTestId("rps-mid-value")).toContainText("1着率 13.3%（15走）");
  await expect(chart.getByTestId("rps-mid-value")).not.toContainText("図の範囲の外");
  // 集計中の段を押すと、その値と走数の吹き出し（隣の公式の期を拾わない）
  await chart.locator(".rps-mid-hit").click();
  await expect(chart.locator(".rps-tip")).toContainText("今期（途中）・当サイト");
  await expect(chart.locator(".rps-tip")).toContainText("1着率 13.3%・15走");

  // 平均ST は件数の表に無いので、集計中の列ごと出さない
  await chart.locator('button[data-metric="avgSt"]').click();
  await expect(chart.getByTestId("rps-mid")).toHaveCount(0);
  await expect(chart.getByTestId("rps-mid-value")).toHaveCount(0);
  // 公式の期の段（.rps-step）と帯（.rps-hit）は前と同じ数（集計中の段は別の部品）
  await expect(chart.locator(".rps-step")).toHaveCount(1);
});

test("集計中の期の読みに失敗しても図を出し、段の代わりに1行で知らせる", async ({ page }) => {
  await page.route("**/rest/v1/racer_term_stats?*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto("/racer/3941");
  const chart = chartOf(page);
  await expect(chart.getByTestId("rps-mid-failed")).toBeVisible({ timeout: 30000 });
  await expect(chart.locator(".racer-official-chart")).toBeVisible();
  await expect(chart.getByTestId("rps-mid")).toHaveCount(0);
});
