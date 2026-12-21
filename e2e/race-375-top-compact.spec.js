// 768px 以下のレース詳細の頭: 見出し「データ分析結果 - 会場 NR」は見た目だけ消し、公式サイトのリンクと AI用にコピーをタブの下へ回して、
// 出走6艇のすぐ下にタブを出す（11/24 の点検 P2、オーナー承認 2026-12-10）。769px 以上の並びは変えない
import { test, expect } from "./fixtures.js";
import { openFixedRaceBeforeStart } from "./smoke/helpers.js";

const FINISHED = "/race/2026-09-29-16-12";
// 出走6艇の下の端からタブまでの空き。間に残るのは思考アシストの入口の行だけ（測ると約150px。直す前は約450px）
const GAP_MAX = 200;

async function top(page, selector) {
  return (await page.locator(selector).first().boundingBox()).y;
}

async function gapToTabs(page) {
  const entrants = await page.locator(".race-entrants").first().boundingBox();
  return (await top(page, ".race-tabs-btn")) - (entrants.y + entrants.height);
}

async function expectH2VisuallyHidden(page) {
  const h2 = page.locator(".prediction-section > h2");
  await expect(h2).toHaveCount(1);
  expect((await h2.boundingBox()).width).toBeLessThanOrEqual(2);
}

test("375px の結果の後: タブが出走6艇のすぐ下に来て、公式サイトのリンクと結果つきでコピーはタブの下", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(FINISHED);
  await expect(page.locator(".ai-copy-result")).toBeVisible({ timeout: 30000 });
  await expectH2VisuallyHidden(page);
  const tabs = await top(page, ".race-tabs-btn");
  expect(await gapToTabs(page)).toBeLessThan(GAP_MAX);
  expect(await top(page, ".official-link-banner")).toBeGreaterThan(tabs);
  expect(await top(page, ".ai-copy-result")).toBeGreaterThan(tabs);
});

test("375px の締切前: AI用にコピーの帯はタブの下、ページ末尾のボタンも残る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-banner")).toBeVisible({ timeout: 30000 });
  await expectH2VisuallyHidden(page);
  const tabs = await top(page, ".race-tabs-btn");
  expect(await gapToTabs(page)).toBeLessThan(GAP_MAX);
  expect(await top(page, ".ai-copy-banner")).toBeGreaterThan(tabs);
  expect(await top(page, ".official-link-banner")).toBeGreaterThan(tabs);
  await expect(page.locator(".ai-copy-btn-inline")).toBeVisible();
});

test("1024px は今の並び: 見出しが見え、公式サイトのリンクはタブの上", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(FINISHED);
  await expect(page.locator(".ai-copy-result")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".prediction-section > h2")).toBeVisible();
  const tabs = await top(page, ".race-tabs-btn");
  expect(await top(page, ".official-link-banner")).toBeLessThan(tabs);
  expect(await top(page, ".ai-copy-result")).toBeLessThan(tabs);
});
