// 選手ページの PC の配置（pc-zero 4/5、2026-12-05 オーナー承認の見本と骨組み）。
// 1440px 以上: 見出しを全幅の1行（名前・支部・級・登録番号・期・年齢）、その下に左 248px（今日の出走・目次・ご意見、貼り付く）＋本文（1088〜1200px）。
// 1439px 以下: 今の並び（今日の出走｜要約の2列、上に貼り付く横の目次）のまま
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const PATH = "/racer/2878";

async function openRacer(page) {
  await page.goto(PATH);
  await expect(page.locator(".racer-profile-header h1")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#racer-profile")).toBeVisible({ timeout: 30000 });
}

const noOverflow = (page) =>
  page.evaluate(
    (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
    OVERFLOW_TOLERANCE_PX,
  );

test("pc-zero 4/5: 1440px 以上は見出しが1行、左に今日の出走・目次、本文は 1088〜1200px", async ({ page }) => {
  test.skip(page.viewportSize().width < 1440, viewportSkipReason("1440px 以上だけの並び"));
  await openRacer(page);
  // 見出しの1行: 登録番号・期・年齢が名前と同じ行に並ぶ
  const facts = page.getByTestId("racer-header-pc-facts");
  await expect(facts).toHaveText(/^登録番号 2878・\d+期・\d+歳$/);
  const h1 = await page.locator(".racer-profile-header h1").boundingBox();
  const factsBox = await facts.boundingBox();
  expect(Math.abs(h1.y + h1.height / 2 - (factsBox.y + factsBox.height / 2))).toBeLessThanOrEqual(12);
  // 同じ3つはプロフィールの最初の枠に出さない
  await expect(page.locator(".racer-pc__main .racer-profile-card > .racer-profile-facts-grid").first()).toBeHidden();

  const rail = page.locator(".racer-pc__rail");
  await expect(rail.locator(".racer-toc--vertical")).toBeVisible();
  await expect(rail.locator(".racer-toc__list a").first()).toHaveText("プロフィール");
  await expect(rail.getByRole("button", { name: "ご意見・不具合を送る" })).toBeVisible();
  await expect(page.locator(".site-fb-btn")).toBeHidden();
  const railBox = await rail.boundingBox();
  const mainBox = await page.locator(".racer-pc__main").boundingBox();
  expect(Math.round(railBox.width)).toBe(248);
  expect(mainBox.width).toBeGreaterThanOrEqual(1088);
  expect(mainBox.width).toBeLessThanOrEqual(1200);
  expect(mainBox.x).toBeGreaterThan(railBox.x + railBox.width);
  // ヘッダーの左右も同じ中身の幅にそろう
  const pageBox = await page.locator(".racer-profile-page").boundingBox();
  const header = await page.locator(".header-content").boundingBox();
  expect(Math.abs(header.width - pageBox.width)).toBeLessThanOrEqual(2);
  expect(await noOverflow(page)).toBe(true);

  // 目次を押すと、その節が見出しの下に来る（左の面の目次の高さを引かない）
  await rail.locator(".racer-toc__list a", { hasText: "公式成績" }).click();
  await expect
    .poll(() => page.locator("#racer-official").evaluate((e) => e.getBoundingClientRect().top))
    .toBeLessThan(160);
  // スクロールしても左の面が画面に残る
  await expect(rail.locator(".racer-toc--vertical")).toBeInViewport();
});

test("pc-zero 4/5: 1439px 以下は見出しの1行も左の面も出さない", async ({ page }) => {
  test.skip(page.viewportSize().width >= 1440, viewportSkipReason("1439px 以下だけの並び"));
  await openRacer(page);
  await expect(page.getByTestId("racer-header-pc-facts")).toHaveCount(0);
  await expect(page.locator(".racer-pc")).toHaveCount(0);
  await expect(page.locator(".racer-toc--vertical")).toHaveCount(0);
});
