import { test, expect } from "./fixtures.js";

// BOA-1723: 開催日のページ（/races/:date）に、その日の全場のレース結果・配当（3連単の組番・払戻金・人気・決まり手）を
// 会場ごとに出す。「競艇 結果 昨日」等の語を受ける一覧で、会場カードの下に置く。日付は録画にある固定の過去日
test.describe.configure({ timeout: 120000 });

test("開催日のページに、開催した全場の 1R〜12R の結果・配当が出て、各 R はレース詳細の結果タブへのリンク", async ({
  page,
}) => {
  await page.goto("/races/2026-10-16", { waitUntil: "domcontentloaded" });
  const section = page.locator("section.date-results");
  await expect(
    section.getByRole("heading", { name: "全場のレース結果・配当" }),
  ).toBeVisible({ timeout: 30000 });

  // 会場カードの開催中の会場と、一覧の会場の数が同じ
  const openVenues = await page.locator(".venue-grid-card--open").count();
  expect(openVenues).toBeGreaterThan(0);
  const venues = section.getByTestId("date-results-venue");
  await expect(venues).toHaveCount(openVenues);

  // 会場の見出しは、その日の会場ページへのリンク
  await expect(venues.first().locator("h3 a")).toHaveAttribute(
    "href",
    /^\/races\/2026-10-16\/\d+$/,
  );

  // 1行目は「1R 組番 ¥払戻金 n人気 決まり手」
  const firstRow = venues.first().getByTestId("date-results-row").first();
  await expect(firstRow).toHaveText(
    /^1R\s*\d-\d-\d\s*¥[\d,]+\s*\d+人気\s*\S+$/,
  );
  await expect(firstRow.locator("th a")).toHaveAttribute(
    "href",
    /^\/race\/2026-10-16-\d{2}-01\?tab=result$/,
  );
  await expect(venues.first().locator("tbody tr")).toHaveCount(12);
});

test("中止になった会場は、各 R に「中止」と出し、組番・払戻金を出さない", async ({
  page,
}) => {
  // 2026-08-11 の江戸川は中止（races.cancellation_status が確定で結果が無い）
  await page.goto("/races/2026-08-11", { waitUntil: "domcontentloaded" });
  const edogawa = page
    .getByTestId("date-results-venue")
    .filter({ has: page.getByRole("heading", { name: "江戸川" }) });
  await expect(edogawa).toBeVisible({ timeout: 30000 });
  await expect(edogawa.getByTestId("date-results-row")).toHaveCount(0);
  await expect(edogawa.locator("tbody tr").first()).toHaveText(/^1R\s*中止$/);
});
