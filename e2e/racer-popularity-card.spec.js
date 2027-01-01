import { test, expect } from "./fixtures.js";

// 選手ページの札「人気と実際の勝ち数」（オーナー承認 2027-01-01）。旗は切なので ?popularity=1 で開く。
// RPC の応答はすべて差し替える（作り物の値）。録画に無い読みを本番へ出さない
const RACER = "/racer/4320";
const RPC = /\/rest\/v1\/rpc\/get_racer_popularity_record/;
const PERIOD = { period_start: "2026-09-29", period_end: "2026-10-08" };
const answer = (route, row) =>
  route.fulfill({ contentType: "application/json", body: JSON.stringify([{ racer_id: 4320, ...PERIOD, ...row }]) });
const ok = (route) => answer(route, { runs: 67, wins: 26, win_exp: 18.1, top3: 50, top3_exp: 41.4 });
const ZERO = { runs: 0, wins: 0, win_exp: 0, top3: 0, top3_exp: 0 };
const open = (page) => page.goto(`${RACER}?popularity=1`);

test.describe("人気と実際の勝ち数（選手ページ）", () => {
  for (const width of [375, 1440]) {
    test(`${width}px: 選手ページの札は1着と3着以内を同じ目盛りの棒で出す`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route(RPC, ok);
      await page.goto(`${RACER}?popularity=1`);
      const card = page.getByTestId("racer-popularity-record");
      await expect(card).toBeVisible({ timeout: 30000 });
      await expect(card).toContainText("2026/9/29〜10/8・67走");
      await expect(card).toContainText("18.1勝");
      await expect(card).toContainText("41.4回");
      const bars = await card.locator(".popularity-card-bar-fill").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
      expect(bars[2]).toBeGreaterThan(bars[0] * 1.5);
      await card.locator(".term-hint__button").click();
      await expect(page.locator(".term-hint__popover")).toContainText("返還（F・L・欠場）");
      const above = width < 1200 ? page.locator(".racer-stat-cards-grid > .racer-stat-card:last-child") : page.locator(".racer-cond-stats");
      const top = await above.boundingBox();
      const box = await card.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(top.y + top.height - 1);
      expect(Math.abs(box.x - top.x)).toBeLessThan(2);
    });
  }

  test("走が無い選手の札は1文だけで、棒を出さない", async ({ page }) => {
    await page.route(RPC, (route) => answer(route, ZERO));
    await open(page);
    const card = page.getByTestId("racer-popularity-record");
    await expect(card).toContainText("この期間に対象の走はありません", { timeout: 30000 });
    await expect(card.locator(".popularity-card-bar")).toHaveCount(0);
  });

  test("集計の行が無いときは、読めないのとは別の1文を出す", async ({ page }) => {
    await page.route(RPC, (route) => answer(route, { ...ZERO, period_start: null, period_end: null }));
    await open(page);
    const card = page.getByTestId("racer-popularity-record");
    await expect(card).toContainText("集計がそろっていないため、出せません", { timeout: 30000 });
    await expect(card.locator(".popularity-card-bar")).toHaveCount(0);
  });

  test("取得の失敗は、札の場所にデータなしと分けて表示する", async ({ page }) => {
    await page.route(RPC, (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "XX000", message: "boom" }) }),
    );
    await open(page);
    await expect(page.getByText("人気と実際の勝ち数を読み込めませんでした。")).toBeVisible({ timeout: 30000 });
  });

  test("旗が切の間（?popularity=1 なし）は、読まず何も出さない", async ({ page }) => {
    let reads = 0;
    await page.route(RPC, (route) => {
      reads += 1;
      return ok(route);
    });
    await page.goto(RACER);
    await expect(page.locator(".racer-stat-cards-grid").first()).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".popularity-card")).toHaveCount(0);
    expect(reads).toBe(0);
  });
});
