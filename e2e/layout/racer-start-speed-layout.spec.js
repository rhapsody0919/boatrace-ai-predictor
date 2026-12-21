// 選手ページ「スタートの速さ」の札（src/components/racer/RacerStartSpeedCard.jsx、オーナー承認 2026-12-10 のモック v5）。
// 全ての幅: 平均ST の札の下に出て、3つの値・走数・比べる相手（同じコースの全艇なら）を出し、横にはみ出さない。
// トップスタート率の「N走中M回」と率が食い違わない。棒の本人の丸は棒の中に収まる。
// 1200px 以上: 左の列（勝率の推移と同じ左端）の、平均ST の札より下に置き、右の列（条件別の成績）と重ならない
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const CARD = "[data-testid='racer-start-speed']";

const rectOf = (page, selector) =>
  page.locator(selector).first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

async function openRacer(page) {
  await page.goto("/racer/4320", { waitUntil: "domcontentloaded" });
  await expect(page.locator(CARD)).toBeVisible({ timeout: 30000 });
}

test.describe("レイアウト: 選手ページのスタートの速さの札", () => {
  test("3つの値と比べる相手を出し、率と回数が食い違わず、はみ出さない", async ({ page }) => {
    await openRacer(page);
    const card = page.locator(CARD);
    await expect(card.locator("h3")).toContainText("スタートの速さ");
    await expect(card).toContainText("直近30走");

    const top = card.locator("[data-testid='racer-start-speed-top']");
    const topText = await top.innerText();
    const rate = Number(topText.match(/([\d.]+)%/)[1]);
    const [, n, k] = topText.match(/(\d+)走中(\d+)回/).map(Number);
    expect(n).toBeGreaterThan(0);
    expect(Math.abs(rate - (k / n) * 100)).toBeLessThan(0.051);
    await expect(top).toContainText("同じコースの全艇なら");

    await expect(card.locator("[data-testid='racer-start-speed-rank']")).toContainText(/\d\.\d{2}位/);
    // 差は符号でなく「速い・遅い」で向きを出す
    await expect(card.locator("[data-testid='racer-start-speed-rel']")).toContainText(/0\.\d{3}秒( 速い| 遅い)?/);
    await expect(card).not.toContainText("+0.");

    // 本人の丸は棒の中（端の丸めを含めて棒の左右の端から丸の半径まで）
    const bars = card.locator(".racer-start-speed-bar");
    for (let i = 0; i < (await bars.count()); i += 1) {
      const bar = await bars.nth(i).boundingBox();
      const me = await bars.nth(i).locator(".racer-start-speed-me").boundingBox();
      expect(me.x).toBeGreaterThanOrEqual(bar.x - me.width / 2 - 1);
      expect(me.x + me.width).toBeLessThanOrEqual(bar.x + bar.width + me.width / 2 + 1);
    }

    // 平均ST の札より下
    const avg = await rectOf(page, ".racer-stat-cards-grid > .racer-stat-card:last-child");
    const box = await rectOf(page, CARD);
    expect(box.top).toBeGreaterThanOrEqual(avg.bottom - 1);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("1200px 以上は左の列に置き、条件別の成績と重ならない", async ({ page }) => {
    test.skip(
      page.viewportSize().width < 1200,
      viewportSkipReason("1200px 以上だけの並び"),
    );
    await openRacer(page);
    await expect(page.locator(".racer-cond-stats")).toBeVisible({ timeout: 30000 });
    const chart = await rectOf(page, "#racer-stats > .racer-stat-chart");
    const card = await rectOf(page, CARD);
    const cond = await rectOf(page, ".racer-cond-stats");
    expect(Math.abs(card.left - chart.left)).toBeLessThanOrEqual(1);
    expect(card.right).toBeLessThanOrEqual(cond.left + 1);
    expect(card.top).toBeGreaterThanOrEqual(chart.bottom - 1);
  });
});
