// レース詳細の 1200〜1439px の頭（pc-zero、2026-12-07 オーナー承認の見本 zz-pczero-race-1280）。
// 左の面が無い幅なので、タブの上の頭（見出し h2・公式サイトのリンク・AI 用にコピー・思考アシスト）を詰め、
// 最初の画面（高さ 720px）にタブの中身の頭が出るようにする。出走6艇は今の1行のまま（2行目の勝率・機は入れない）。
// 1199px 以下・1440px 以上は変えない（1440px 以上は左の面の並び、1199px 以下は元の縦の並び）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const PATH = "/race/2026-09-29-16-12?tab=waku";
const HEIGHT = 720;

async function openRace(page, width) {
  await page.setViewportSize({ width, height: HEIGHT });
  await page.goto(PATH);
  await expect(page.locator(".race-tabs-panel").first()).toBeVisible();
}

const noOverflow = (page) =>
  page.evaluate(
    (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
    OVERFLOW_TOLERANCE_PX,
  );

// 帯の幅（1440px の組で1回だけ見る。プロジェクトごとに同じ幅を繰り返さない）
test.beforeEach(({ page }) => {
  test.skip(page.viewportSize().width !== 1440, viewportSkipReason("幅は試験の中で切り替える。1440px の組で1回だけ見る"));
});

for (const width of [1200, 1280, 1439]) {
  test(`pc-zero: ${width}px は頭を詰め、最初の画面（${HEIGHT}px）にタブの中身の頭が出る`, async ({ page }) => {
    await openRace(page, width);
    const tabsTop = await page.locator("[role='tablist']").first().evaluate((el) => el.getBoundingClientRect().top);
    const panelTop = await page.locator(".race-tabs-panel").first().evaluate((el) => el.getBoundingClientRect().top);
    // タブの列が最初の画面に入り、中身の頭が 60px 以上見える
    expect(tabsTop).toBeLessThan(HEIGHT - 100);
    expect(panelTop).toBeLessThan(HEIGHT - 60);
    // h2 は見出しとして残す（見た目だけ消す）。公式サイトのリンク・思考アシストは見える
    const h2 = page.locator(".prediction-section > h2");
    await expect(h2).toHaveCount(1);
    expect((await h2.boundingBox()).width).toBeLessThanOrEqual(2);
    await expect(page.locator(".official-link-banner a")).toBeVisible();
    await expect(page.locator(".assist-entry-row")).toBeVisible();
    // 公式サイトのリンクと思考アシストは、タブの上の同じ帯の中（縦に重ならない）
    const official = await page.locator(".official-link-banner").boundingBox();
    const assist = await page.locator(".assist-entry-row").boundingBox();
    expect(assist.x).toBeGreaterThan(official.x + official.width);
    expect(assist.y).toBeLessThan(official.y + official.height);
    // 出走6艇は1行のまま、左の面・2行目の数字は出さない
    const ys = await page.locator(".race-entrants__item").evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );
    expect(ys).toHaveLength(6);
    expect(new Set(ys).size).toBe(1);
    await expect(page.getByTestId("race-pc-rail")).toHaveCount(0);
    await expect(page.getByTestId("race-pc-rail-nums")).toHaveCount(0);
    expect(await noOverflow(page)).toBe(true);
  });
}

for (const width of [1199, 1440]) {
  test(`pc-zero: ${width}px は頭を詰めない（h2 は見えたまま、帯にしない）`, async ({ page }) => {
    await openRace(page, width);
    const h2 = page.locator(".prediction-section > h2");
    expect((await h2.boundingBox()).height).toBeGreaterThan(20);
    const display = await page.locator(".prediction-section").evaluate((el) => getComputedStyle(el).display);
    expect(display).toBe("block");
    expect(await noOverflow(page)).toBe(true);
  });
}
