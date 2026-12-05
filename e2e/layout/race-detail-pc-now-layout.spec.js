// レース詳細の PC の右の面「レースの今」（pc-zero 2/5、2026-12-05 オーナー承認の見本）。
// 1800px 以上: 左 248＋本文（1088〜1200）＋右 320 の3列、右の面は貼り付く。確定後は着順・3連単・返還と気象。
// 1799px 以下: 右の面は出さない（1440〜1799px は 1/5 の2列のまま）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

// 児島 2026-09-29 12R（確定済み）
const PATH = "/race/2026-09-29-16-12?tab=waku";

async function openRace(page) {
  await page.goto(PATH);
  await expect(page.locator(".race-tabs, [role='tablist']").first()).toBeVisible();
}

const noOverflow = (page) =>
  page.evaluate(
    (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
    OVERFLOW_TOLERANCE_PX,
  );

test("pc-zero 2/5: 1920px は右に「レースの今」の面 320px、本文は 1200px のまま、確定後は着順と3連単", async ({ page }) => {
  test.skip(page.viewportSize().width < 1800, viewportSkipReason("1800px 以上だけの並び"));
  await openRace(page);
  const now = page.getByTestId("race-pc-now");
  await expect(now).toBeVisible();
  await expect(now.getByRole("heading", { name: "レースの結果" })).toBeVisible();
  await expect(now.locator(".rpn__order .rol-boat-badge")).toHaveCount(3);
  await expect(now).toContainText(/3連単\s*(¥[\d,]+|—)/);
  await expect(now).toContainText("返還");
  await expect(now).toContainText("天候");
  const rail = await page.locator(".race-pc__rail").boundingBox();
  const main = await page.locator(".race-pc__main").boundingBox();
  const side = await page.locator(".race-pc__side").boundingBox();
  expect(Math.round(side.width)).toBe(320);
  expect(main.x).toBeGreaterThan(rail.x + rail.width);
  expect(side.x).toBeGreaterThan(main.x + main.width);
  // 本文の上限 1200（BOA-612）は保つ
  expect(main.width).toBeGreaterThanOrEqual(1088);
  expect(main.width).toBeLessThanOrEqual(1200);
  expect(await noOverflow(page)).toBe(true);
  // スクロールしても右の面が画面に残る
  await page.mouse.wheel(0, 1200);
  await expect
    .poll(async () => (await page.locator(".race-pc__side").boundingBox()).y)
    .toBeLessThan(120);
  await expect(now).toBeInViewport();
});

test("pc-zero 2/5: 1800px でも本文は 1088px 以上で横にはみ出さない", async ({ page }) => {
  test.skip(page.viewportSize().width !== 1920, viewportSkipReason("1800px は 1920px の組で1回だけ見る"));
  await page.setViewportSize({ width: 1800, height: 900 });
  await openRace(page);
  await expect(page.getByTestId("race-pc-now")).toBeVisible();
  const main = await page.locator(".race-pc__main").boundingBox();
  expect(main.width).toBeGreaterThanOrEqual(1088);
  expect(await noOverflow(page)).toBe(true);
});

test("pc-zero 2/5: 1799px 以下は右の面を出さない", async ({ page }) => {
  test.skip(page.viewportSize().width >= 1800, viewportSkipReason("1799px 以下だけの並び"));
  await openRace(page);
  await expect(page.getByTestId("race-pc-now")).toHaveCount(0);
  await expect(page.locator(".race-pc__side")).toHaveCount(0);
});
