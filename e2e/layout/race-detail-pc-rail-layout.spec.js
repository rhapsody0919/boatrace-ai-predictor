// レース詳細の PC の配置（pc-zero、2026-12-05 オーナー承認の骨組みと見本、RaceEntrantsSummary の variant）。
// 1440px 以上: 左に6艇の面（248px、貼り付く）＋本文（下限 1088px）。浮いたご意見のボタンは消し、面の一番下に入口。
// 1439px 以下: 元の「出走6艇」の行のまま（1200〜1439px の帯は見送り。イン屋の札と前付けの事実が入らない）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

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

test("pc-zero: 1440px 以上は左に6艇の面、本文は 1088px 以上、浮いたご意見のボタンは出ない", async ({ page }) => {
  test.skip(page.viewportSize().width < 1440, viewportSkipReason("1440px 以上だけの並び"));
  await openRace(page);
  const rail = page.getByTestId("race-pc-rail");
  await expect(rail).toBeVisible();
  await expect(rail.locator(".race-entrants__item")).toHaveCount(6);
  // 2行目は勝率・機の2組（数字か —）
  await expect(rail.locator(".race-entrants__item").first()).toContainText(/勝率\s*(\d+\.\d{2}|—)/);
  await expect(rail.locator(".race-entrants__item").first()).toContainText(/機\s*(\d+\.\d|—)%/);
  const railBox = await page.locator(".race-pc__rail").boundingBox();
  const mainBox = await page.locator(".race-pc__main").boundingBox();
  expect(Math.round(railBox.width)).toBe(248);
  expect(mainBox.width).toBeGreaterThanOrEqual(1088);
  expect(mainBox.x).toBeGreaterThan(railBox.x + railBox.width);
  // ヘッダーの左右も同じ中身の幅にそろう
  const page2 = await page.locator(".race-detail-page-v2").boundingBox();
  const header = await page.locator(".header-content").boundingBox();
  expect(Math.abs(header.width - page2.width)).toBeLessThanOrEqual(2);
  // 同じ6艇を2回出さない（出走6艇の行は左の面の中の1つだけ）
  await expect(page.getByTestId("race-entrants")).toHaveCount(1);
  await expect(page.locator(".site-fb-btn")).toBeHidden();
  await expect(rail.getByRole("button", { name: "ご意見・不具合を送る" })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  // スクロールしても左の面が画面に残る
  await page.mouse.wheel(0, 1200);
  await expect
    .poll(async () => (await page.locator(".race-pc__rail").boundingBox()).y)
    .toBeLessThan(120);
  await expect(rail.locator(".race-entrants__item").first()).toBeInViewport();
});

test("pc-zero: 1280px（1200〜1439px）は今の1本の列のまま（左の面も数字も出さない）", async ({ page }) => {
  test.skip(page.viewportSize().width !== 1440, viewportSkipReason("1280px は 1440px の組で1回だけ見る"));
  await page.setViewportSize({ width: 1280, height: 800 });
  await openRace(page);
  await expect(page.getByTestId("race-entrants")).toBeVisible();
  await expect(page.getByTestId("race-pc-rail")).toHaveCount(0);
  await expect(page.locator(".site-fb-btn")).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
});

test("pc-zero: 1439px 以下は元の出走6艇の行のまま（PC の面は出さない）", async ({ page }) => {
  test.skip(page.viewportSize().width >= 1440, viewportSkipReason("1439px 以下だけの並び"));
  await openRace(page);
  await expect(page.getByTestId("race-entrants")).toBeVisible();
  await expect(page.getByTestId("race-pc-rail")).toHaveCount(0);
  await expect(page.getByTestId("race-pc-rail-nums")).toHaveCount(0);
  await expect(page.locator(".race-pc")).toHaveCount(0);
});
