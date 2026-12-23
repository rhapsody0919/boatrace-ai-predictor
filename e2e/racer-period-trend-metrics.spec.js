import { test, expect } from "./fixtures.js";

/**
 * 選手ページの「期ごとの推移（公式）」の図で、勝率・1着率・2連対率・3連対率・平均ST を切り替えられること
 * （オーナー 2026-12-02「選手ページで見られる線を1着率、2連率、3連率・ST を見られるように」）。
 * - 既定は勝率（見出し「勝率の推移（公式の期ごと）」は前と同じ）
 * - 押すと見出し・縦軸・吹き出しの指標の名前が替わる。率は %の目盛り（10 刻み）、平均ST は上ほど速い（縦軸が逆）
 * - 公式が今日使っている級を決めた期を点線の枠で示し、横軸に成績を集め始めた月を添える
 * 録画の再生で 3941（期別の行が多い選手）。時計は録画の時刻に固定
 */

const chartOf = (page) =>
  page.locator(".racer-stat-chart", { has: page.locator(".racer-official-chart") });

// 図の下の長い説明は1行＋「?」に移した（オーナー 2026-12-23）。中身は「?」を開いて見る
const hintOf = async (page, chart) => {
  await chart.locator(".racer-official-note .term-hint__button").click();
  return page.locator(".term-hint__popover");
};

test("期ごとの推移は指標を切り替えられ、見出し・縦軸・吹き出しが替わる", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/racer/3941");
  const chart = chartOf(page);
  await expect(chart.locator("h3")).toHaveText("勝率の推移（公式の期ごと）", { timeout: 30000 });
  await expect(chart.locator('button[data-metric="winRate"]')).toHaveAttribute("aria-pressed", "true");

  await chart.locator('button[data-metric="firstRate"]').click();
  await expect(chart.locator("h3")).toHaveText("1着率の推移（公式の期ごと）");
  await expect(chart.locator('button[data-metric="firstRate"]')).toHaveAttribute("aria-pressed", "true");
  const yTicks = chart.locator(".trc-grid + .trc-tick");
  const pctTicks = (await yTicks.allTextContents()).map(Number);
  expect(pctTicks.length).toBeGreaterThanOrEqual(3);
  for (const v of pctTicks) {
    expect(v % 10).toBe(0);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
  }
  await expect(chart.locator(".rps-step")).toHaveCount(1);
  await chart.locator(".rps-hit").last().click();
  await expect(chart.locator(".rps-tip")).toContainText(/1着率 \d+\.\d%・\d+走/);

  await chart.locator('button[data-metric="avgSt"]').click();
  await expect(chart.locator("h3")).toHaveText("平均STの推移（公式の期ごと）");
  const stTicks = (await yTicks.allTextContents()).map(Number);
  expect(stTicks.length).toBeGreaterThanOrEqual(3);
  // 上ほど速い: 上の目盛り（先に描く）ほど小さい値
  const tops = await yTicks.evaluateAll((els) =>
    els.map((e) => ({ v: Number(e.textContent), y: e.getBoundingClientRect().y })),
  );
  const sorted = [...tops].sort((a, b) => a.y - b.y);
  expect(sorted[0].v).toBeLessThan(sorted.at(-1).v);
  for (const v of stTicks) expect(v).toBeLessThan(0.5);
  await expect(await hintOf(page, chart)).toContainText("上ほど速い");
});

test("今の級を決めた期の点線の枠と、成績を集め始めた月の札が出る", async ({ page }) => {
  await page.goto("/racer/3941");
  const chart = chartOf(page);
  await expect(chart.getByTestId("rps-in-use")).toBeAttached({ timeout: 30000 });
  // 枠の見出しに、その期の成績の期間（例「25年11月〜26年4月」）。枠の下に隣の期の月の札を置かない（今の級をその月からの成績で決めたように読めた）
  await expect(chart.getByTestId("rps-in-use")).toContainText(/今の級を決めた半年（\d{2}年\d{1,2}月〜\d{2}年\d{1,2}月）/);
  const hint = await hintOf(page, chart);
  await expect(hint).toContainText(/点線の枠の\d{2}年\d{1,2}月〜\d{2}年\d{1,2}月の成績で今の級が決まりました/);
  // 枠より新しい公式の期は発表済みの次の級（「次の級を決める半年」と書くと頭の「2027年1月から（公式発表）」と食い違った）
  await expect(hint).toContainText(/段は\d{4}年(1|7)月から使う級を決めた半年（\d{2}年\d{1,2}月〜\d{2}年\d{1,2}月、公式発表）です/);
  const from = chart.locator(".rps-from");
  await expect(from.first()).toHaveText(/^\d{2}年\d{1,2}月〜$/);
  // 枠は期の帯1つ分で、最新の期より右に出ない
  const box = await chart.getByTestId("rps-in-use").locator("rect").boundingBox();
  const last = await chart.locator(".rps-hit").last().boundingBox();
  expect(box.x).toBeLessThanOrEqual(last.x + 1);
});
