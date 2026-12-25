// トップ: 24会場の一覧は締切・注意度の入口・近道の直下で、AI予想の3節はその後（オーナー 2026-12-25、案A）。
// PC は右の列の案内を先、AI予想を一覧の下に全幅で置き、DOM の順（Tab・読み上げ）も「一覧 → 右の列 → AI」
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

async function open(page) {
  // AI予想の表は空で返す（並びだけを見る。録画に無い要求を本番へ出さない）
  await page.route(/\/rest\/v1\/(rookie_daily|outer_alert_daily|outer_alert_predictions)\?/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("outer-alert-disc")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".venue-grid-card--open, .venue-grid-card--closed").first()).toBeVisible({ timeout: 30000 });
}

const boxes = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [
        ["shortcuts", ".daily-shortcuts"],
        ["title", ".home-venue-grid-title"],
        ["grid", ".venue-grid"],
        ["ai", "#outer-alert"],
        ["picks", "#ai-picks h2"],
      ].map(([k, s]) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [k, { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY, width: r.width }];
      }),
    ),
  );

const domAfter = (page, a, b) =>
  page.evaluate(([x, y]) => !!(document.querySelector(x).compareDocumentPosition(document.querySelector(y)) & Node.DOCUMENT_POSITION_FOLLOWING), [a, b]);

test("スマホ: 会場の一覧は近道の直下で、AI予想は一覧の後", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 767, viewportSkipReason("スマホの並び。767px 以下だけ"));
  await open(page);
  const b = await boxes(page);
  expect(b.title.top - b.shortcuts.bottom).toBeLessThan(48);
  expect(b.ai.top).toBeGreaterThanOrEqual(b.grid.bottom);
  expect(await domAfter(page, ".venue-grid", "#outer-alert")).toBe(true);
  await expect(page.locator("#ai-picks h2")).toContainText("今日の AI予想");
  // AI の節の見出しが、上の「24会場の開催状況」より大きくならない（区画の h2 の大きさが及んでいた）
  const size = (s) => page.locator(s).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await size("#ai-picks h2")).toBeLessThanOrEqual(await size(".home-venue-grid-title"));
});

test("PC: 会場の一覧は近道の直下、AI予想は一覧の下に全幅で、DOM は右の列の案内の後", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200, viewportSkipReason("PC の並び。1200px 以上だけ"));
  await open(page);
  const b = await boxes(page);
  expect(b.title.top - b.shortcuts.bottom).toBeLessThan(48);
  expect(b.ai.top).toBeGreaterThanOrEqual(b.grid.bottom);
  expect(b.ai.width).toBeGreaterThan(b.grid.width);
  expect(await domAfter(page, ".home-today-board > :is(.first-visit-guide-card, .intro-banner)", "#outer-alert")).toBe(true);
});
