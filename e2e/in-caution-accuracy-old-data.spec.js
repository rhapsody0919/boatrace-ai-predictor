import { test, expect } from "./fixtures.js";

/**
 * /accuracy のイン崩れ注意度の実績: 2着・3着・3着外の無い古い集計（本番で in_caution_bands.py --full を回す前の公開前の検証）でも、
 * 区分の行に全レースの1着率を出し（差だけにしない）、「?」は無い棒とイン飛びを説明しない（ファン評価 2026-11-30 P2）。
 * DB に依存しないよう accuracy_cache を差し替える（e2e/in-caution-accuracy.spec.js と同じ件数で、内訳のキーが無い形）。
 */

const PRE = {
  from: "2025-06-01",
  to: "2026-10-10",
  base: { n: 75295, nonWin: 34194 },
  byLevel: {
    low: { n: 21027, nonWin: 5716 },
    mid: { n: 32169, nonWin: 13962 },
    high: { n: 22071, nonWin: 14503 },
  },
  sparse: { n: 28, nonWin: 13 },
};

test("/accuracy: 内訳の無い古い集計でも全レースの1着率を出し、「?」は棒とイン飛びを説明しない", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.route("**/rest/v1/accuracy_cache*", (route) =>
    route.fulfill({
      status: 200,
      json: route.request().url().includes("in_caution_accuracy")
        ? [
            {
              data: {
                calculatedAt: "2026-10-17T17:40:00Z",
                def: "gapband-r-v1",
                prelaunch: PRE,
                postlaunch: null,
              },
            },
          ]
        : [],
    }),
  );
  await page.goto("/accuracy");
  const chart = page.locator(".ica");
  await expect(chart.locator(".ica-row")).toHaveCount(3, { timeout: 20000 });
  const first = chart.locator(".ica-row").first();
  await expect(first).toContainText(/1着率\s*34\.3%/);
  await expect(first).toContainText("全レースより −20.3pt");
  await expect(first).toContainText("全レース 1着率 54.6%");
  await expect(first).not.toContainText("イン飛び");
  await expect(chart.locator(".icl-stack")).toHaveCount(0);
  await chart
    .locator(".ica-card-head")
    .getByRole("button", { name: "用語の説明を見る" })
    .click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("2着・3着の内訳がまだ無い期間");
  await expect(popover).not.toContainText("太い棒");
});
