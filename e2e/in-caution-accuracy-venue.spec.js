import { test, expect } from "./fixtures.js";

/**
 * /accuracy のイン崩れ注意度の実績: 会場の選択と24会場の一覧（オーナー 2026-11-30 承認の v12）。
 * 会場を選ぶと区分の行がその会場になり、比べる全レースもその会場の全レースになる。一覧は全国＋24会場を会場コード順で、
 * 1着率とイン飛びを切り替える。内訳の無い古い集計では見出しの「?」が棒とイン飛びを説明しない（ファン評価 11/30 P2）。
 * DB に依存しないよう accuracy_cache を差し替える。
 */

const sums = (n, win, second, third) => ({
  n,
  nonWin: n - win,
  second,
  third,
  out3: n - win - second - third,
});
const venueSection = (k) => ({
  base: sums(3000, 1650 + k, 600, 300),
  byLevel: {
    high: sums(800, 280 + k, 200, 120),
    mid: sums(1300, 730, 260, 130),
    low: sums(890, 640 - k, 140, 50),
  },
  sparse: { n: 10, nonWin: 5 },
});
const byVenue = Object.fromEntries(
  Array.from({ length: 24 }, (_, i) => [String(i + 1).padStart(2, "0"), venueSection(i)]),
);
const PRE = {
  from: "2025-06-01",
  to: "2026-10-10",
  ...venueSection(0),
  base: sums(72000, 39600, 14400, 7200),
  byLevel: {
    high: sums(19200, 6720, 4800, 2880),
    mid: sums(31200, 17520, 6240, 3120),
    low: sums(21360, 15360, 3360, 1200),
  },
  sparse: { n: 240, nonWin: 120 },
  byVenue,
};

const mockCache = (page, prelaunch) =>
  page.route("**/rest/v1/accuracy_cache*", (route) =>
    route.fulfill({
      status: 200,
      json: route.request().url().includes("in_caution_accuracy")
        ? [{ data: { calculatedAt: "2026-11-29T17:40:00Z", def: "gapband-r-v1", prelaunch, postlaunch: null } }]
        : [],
    }),
  );

test("/accuracy: 会場を選ぶと区分の行がその会場になり、一覧は24会場をコード順で1着率とイン飛びを切り替える", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await mockCache(page, PRE);
  await page.goto("/accuracy");
  const chart = page.locator(".ica");
  await expect(chart.locator(".ica-row")).toHaveCount(3, { timeout: 20000 });
  await expect(chart.locator(".ica-row").first()).toContainText(/1着率\s*35\.0%/);

  // 一覧: 全国＋24会場、会場コード順。全レースの列が先頭
  const table = chart.locator(".icv-table");
  await expect(table.locator("tbody tr")).toHaveCount(25);
  await expect(table.locator("tbody tr").nth(1).locator("th")).toHaveText("桐生");
  await expect(table.locator("tbody tr").nth(24).locator("th")).toHaveText("大村");
  await expect(table.locator("thead th").nth(1)).toHaveText("全レース");
  // 桐生: 全レース 1650/3000=55.0%、崩れやすい 280/800=35.0%
  await expect(table.locator("tbody tr").nth(1)).toContainText("55.0%");
  await expect(table.locator("tbody tr").nth(1)).toContainText("35.0%");
  await chart.locator(".icv").getByRole("button", { name: "イン飛び" }).click();
  await expect(table.locator("thead th").first()).toContainText("イン飛び");
  // 桐生の崩れやすいのイン飛び: (800-280-200-120)/800=25.0%
  await expect(table.locator("tbody tr").nth(1)).toContainText("25.0%");

  // 会場名を押すと区分の行がその会場（大村: 崩れやすい 303/800=37.9%、全レース 1673/3000=55.8%）
  await table.getByRole("button", { name: "大村" }).click();
  const bars = chart.locator(".ica-bars");
  await expect(bars.locator(".ica-card-title")).toHaveText("注意度別　1号艇の結果（大村）");
  await expect(bars).toContainText("比べる「全レース」は大村の全レースです");
  await expect(bars.locator(".ica-row").first()).toContainText(/1着率\s*37\.9%/);
  await expect(bars.locator(".ica-row").first()).toContainText("全レース 1着率 55.8%");
  await expect(chart.locator(".ica-venue-select")).toHaveValue("24");
  // 期間の行のレース数も大村の数（ファン評価 11/30 P2）
  await expect(chart.getByTestId("ica-period")).toContainText("3,000レース");

  // 選択で全国に戻す
  await chart.locator(".ica-venue-select").selectOption("");
  await expect(bars.locator(".ica-card-title")).toHaveText("注意度別　1号艇の結果");
  await expect(bars.locator(".ica-row").first()).toContainText(/1着率\s*35\.0%/);
});

test("/accuracy: 内訳の無い古い集計では見出しの「?」が棒とイン飛びを説明せず、会場の一覧も出さない", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  const strip = ({ n, nonWin }) => ({ n, nonWin });
  await mockCache(page, {
    from: PRE.from,
    to: PRE.to,
    base: strip(PRE.base),
    byLevel: { high: strip(PRE.byLevel.high), mid: strip(PRE.byLevel.mid), low: strip(PRE.byLevel.low) },
    sparse: PRE.sparse,
  });
  await page.goto("/accuracy");
  const chart = page.locator(".ica");
  await expect(chart.locator(".ica-row")).toHaveCount(3, { timeout: 20000 });
  await expect(chart.locator(".icv")).toHaveCount(0);
  await expect(chart.locator(".ica-venue-select")).toHaveCount(0);
  const hint = chart.locator(".ica-title-row").getByRole("button", { name: "用語の説明を見る" });
  await hint.click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("この期間は2着・3着の内訳がまだありません");
  await expect(popover).not.toContainText("イン飛び");
  await hint.click();
});
