// 会場ページの PC の配置（pc-zero 3/5、2026-12-05 オーナー承認の見本）。
// 1440px 以上: 左にこの日の12R の面（248px、貼り付く）＋本文（1088〜1200px）。12R のカードは本文に残す（見本のファン評価 P1）。
// 見出しの 1R〜12R・浮いたご意見のボタンは出さず、面の一番下に入口。1439px 以下は今の1本の列のまま
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const PATH = "/venue/12";

async function openVenue(page) {
  await page.goto(PATH);
  await expect(page.locator(".race-card").first()).toBeVisible({ timeout: 30000 });
}

const noOverflow = (page) =>
  page.evaluate(
    (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
    OVERFLOW_TOLERANCE_PX,
  );

test("pc-zero 3/5: 1440px 以上は左に12R の面、本文は 1088〜1200px、12R のカードは本文に残る", async ({ page }) => {
  test.skip(page.viewportSize().width < 1440, viewportSkipReason("1440px 以上だけの並び"));
  await openVenue(page);
  const rail = page.getByTestId("venue-pc-rail");
  await expect(rail).toBeVisible();
  const rows = rail.locator(".vpc-rail__row");
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  // 面の行は各レース詳細へのリンク
  await expect(rows.first()).toHaveAttribute("href", /\/race\/\d{4}-\d{2}-\d{2}-12-\d+$/);
  // 出走表のカードは本文に、面と同じ数だけ残る
  const main = page.locator(".venue-pc__main");
  await expect(main.locator(".race-card")).toHaveCount(count);
  const railBox = await page.locator(".venue-pc__rail").boundingBox();
  const mainBox = await main.boundingBox();
  expect(Math.round(railBox.width)).toBe(248);
  expect(mainBox.width).toBeGreaterThanOrEqual(1088);
  expect(mainBox.width).toBeLessThanOrEqual(1200);
  expect(mainBox.x).toBeGreaterThan(railBox.x + railBox.width);
  // ヘッダーの左右も同じ中身の幅にそろう
  const pageBox = await page.locator(".venue-race-list-page").boundingBox();
  const header = await page.locator(".header-content").boundingBox();
  expect(Math.abs(header.width - pageBox.width)).toBeLessThanOrEqual(2);
  await expect(page.locator(".venue-meet-heading__races")).toBeHidden();
  await expect(page.locator(".site-fb-btn")).toBeHidden();
  await expect(rail.getByRole("button", { name: "ご意見・不具合を送る" })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  // スクロールしても左の面が画面に残る
  await page.mouse.wheel(0, 1500);
  await expect
    .poll(async () => (await page.locator(".venue-pc__rail").boundingBox()).y)
    .toBeLessThan(120);
  await expect(rows.first()).toBeInViewport();
});

test("pc-zero 3/5: 1439px 以下は左の面を出さない（今の1本の列）", async ({ page }) => {
  test.skip(page.viewportSize().width >= 1440, viewportSkipReason("1439px 以下だけの並び"));
  await openVenue(page);
  await expect(page.getByTestId("venue-pc-rail")).toHaveCount(0);
  await expect(page.locator(".venue-pc")).toHaveCount(0);
});
