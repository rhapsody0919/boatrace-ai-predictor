import { test, expect } from "./fixtures.js";

// 出走表のいちばん下の2行「人気と実際の勝ち数」（オーナー承認 2027-01-01）。旗は切なので ?popularity=1 で開く。
// RPC の応答はすべて差し替える（作り物の値）。録画に無い読みを本番へ出さない
const RACE = "/race/2026-10-09-20-09";
const RPC = /\/rest\/v1\/rpc\/get_racer_popularity_record/;

// 出走表の6艇: 上回った・下回った・30走未満・0走・3桁にならない範囲の値
const SAMPLES = [
  [67, 26, 18.1, 50, 41.4],
  [75, 5, 15.4, 37, 45.2],
  [12, 3, 1.8, 6, 5.1],
  [0, 0, 0, 0, 0],
  [55, 10, 7.0, 30, 26.2],
  [81, 15, 17.9, 51, 51.2],
];
const PERIOD = { period_start: "2026-09-29", period_end: "2026-10-08" };
const rowsFor = (ids) =>
  ids.map((id, i) => {
    const [runs, wins, win_exp, top3, top3_exp] = SAMPLES[i % SAMPLES.length];
    return { racer_id: id, runs, wins, win_exp, top3, top3_exp, ...PERIOD };
  });
const ok = (route) =>
  route.fulfill({ contentType: "application/json", body: JSON.stringify(rowsFor(route.request().postDataJSON().p_racer_ids)) });
const uncounted = (route) =>
  route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(
      route.request().postDataJSON().p_racer_ids.map((id) => ({ racer_id: id, runs: 0, wins: 0, win_exp: 0, top3: 0, top3_exp: 0, period_start: null, period_end: null })),
    ),
  });
const broken = (route) =>
  route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "XX000", message: "boom" }) });

async function openTable(page, query = "?popularity=1") {
  await page.goto(`${RACE}${query}`);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const table = page.locator(".drt-table").first();
  await expect(table).toBeVisible({ timeout: 30000 });
  return table;
}
const rowsOf = (table) => table.locator("tbody tr").filter({ hasText: "人気どおり" });
const BAND = "「人気と実際」の行を読み込めませんでした。";

test.describe("人気と実際の勝ち数", () => {
  for (const width of [375, 1440]) {
    test(`${width}px: 出走表の下の2行に1着と3着内を分けて出し、レースの日の前日までを読む`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route(RPC, ok);
      const asked = page.waitForRequest(RPC);
      const table = await openTable(page);
      // 期間の終わりはレースの日の前日まで（RPC は p_before より前の日だけを足す）。過去のレースを開いても後の走は入らない
      expect((await asked).postDataJSON().p_before).toBe("2026-10-09");
      const rows = rowsOf(table);
      await expect(rows).toHaveCount(2, { timeout: 30000 });
      await expect(table.locator("tbody tr").last()).toContainText("人気どおり");
      await expect(rows.first()).toContainText(width < 500 ? "1着数" : "人気と実際（1着）");
      await expect(rows.last()).toContainText(width < 500 ? "3着内数" : "人気と実際（3着内）");
      await expect(rows.first().locator("td.drt-cell")).toHaveText(["26(18.1)", "5(15.4)", "3(1.8)", "—", "10(7.0)", "15(17.9)"]);
      await expect(rows.last().locator("td.drt-cell")).toHaveText([
        "50(41.4)67走",
        "37(45.2)75走",
        "6(5.1)12走",
        "—",
        "30(26.2)55走",
        "51(51.2)81走",
      ]);
      const overflow = await rows.locator("td.drt-cell").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
      expect(overflow).toBe(0);
      await rows.first().locator(".term-hint__button").click();
      await expect(page.locator(".term-hint__popover")).toContainText("+8.4pt");
      await page.keyboard.press("Escape");
      await rows.last().locator(".term-hint__button").click();
      await expect(page.locator(".term-hint__popover")).toContainText("+11.4pt");
      // 375px の列には始まりの日だけを出すので、終わりの日は「?」の頭で読める
      await expect(page.locator(".term-hint__popover")).toContainText("2026/9/29〜10/8");
    });
  }

  test("旗が切の間（?popularity=1 なし）は、読まず何も出さない", async ({ page }) => {
    let reads = 0;
    await page.route(RPC, (route) => {
      reads += 1;
      return ok(route);
    });
    const table = await openTable(page, "");
    await expect(table.locator("tbody tr").first()).toBeVisible();
    await expect(rowsOf(table)).toHaveCount(0);
    expect(reads).toBe(0);
  });

  test("集計の行が無いときは行を出さず、読めないのとは別の文を出す", async ({ page }) => {
    await page.route(RPC, uncounted);
    const table = await openTable(page);
    await expect(page.getByText("「人気と実際」の行は、集計がそろっていないため出せません。")).toBeVisible({ timeout: 30000 });
    await expect(rowsOf(table)).toHaveCount(0);
    await expect(page.getByText(BAND)).toHaveCount(0);
  });

  test("取得の失敗は、表の下にデータなしと分けて表示する", async ({ page }) => {
    await page.route(RPC, broken);
    const table = await openTable(page);
    const band = page.getByText(BAND);
    await expect(band).toBeVisible({ timeout: 30000 });
    await expect(rowsOf(table)).toHaveCount(0);
    expect((await band.boundingBox()).y).toBeGreaterThan((await table.boundingBox()).y);
  });
});
