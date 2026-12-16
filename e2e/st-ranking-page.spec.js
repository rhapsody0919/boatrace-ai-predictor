import { test, expect, e2eTodayJST } from "./fixtures.js";

// スタートの速さランキング（/racers/st-ranking、docs/design/racer-st-ranking/approved.md）。
// 表 racer_st_ranking は本番に行が無くても動くよう、行を固定する。日付は録画の時刻（e2eTodayJST）からの相対にする。
// 録画は --list の時点では読めないので、日付に触れる物は関数にしてテストの中で呼ぶ
const dayShift = (days) => new Date(Date.parse(`${e2eTodayJST()}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

const row = (id, cls, top, extra = {}) => ({
  racer_id: id, racer_class: cls, window_runs: 90, ranked_runs: 90, top_count: top, rank_sum: 250,
  st_sum: 10.8, st_sumsq: 1.4, rel_sum: 4.0, rel_sumsq: 0.4, rel_runs: 90, course1_runs: 18,
  window_start: dayShift(-150), window_end: dayShift(-1), window_size: 90, rule_version: 1, ...extra,
});
function makeRows() {
  // 60人（50人ずつの2ページ目が出る）。トップスタート数は 80 から 1 ずつ下がり（走数90を超えない）、先頭の2人だけ同じ
  const rows = Array.from({ length: 60 }, (_, i) => row(5000 + i, ["A1", "A2", "B1", "B2"][i % 4], i === 1 ? 80 : 80 - i));
  // 載せない行: 走数が90に届かない・窓が1年より古い
  rows.push(row(6000, "B1", 10, { window_runs: 60 }), row(6001, "B1", 10, { window_start: dayShift(-400) }));
  return rows;
}
const racersOf = (rows) => rows.map((r) => ({ racer_id: r.racer_id, name: `試験 選手${r.racer_id}`, branch: "東京", birth_date: "1990-01-01", registration_period: "100期", hometown: "東京都", height_cm: 170, weight_kg: 52 }));

// 表の返し方は mode で切り替える（page.unroute は verify-e2e-no-unroute が止める）
async function mockTables(page, tableRows) {
  const racers = racersOf(tableRows);
  const mode = { fail: false };
  await page.route("**/rest/v1/racer_st_ranking?*", (route) =>
    mode.fail ? route.fulfill({ status: 500, json: { message: "test failure" } }) : route.fulfill({ json: tableRows }));
  await page.route("**/rest/v1/racer_profiles?*", (route) => route.fulfill({ json: racers }));
  return mode;
}

test("順位は同じ値で同じ順位になり、載せない行は数えず、50人ずつ出る", async ({ page }) => {
  await mockTables(page, makeRows());
  await page.goto("/racers/st-ranking");
  const list = page.locator(".st-rank__row");
  await expect(list).toHaveCount(50);
  await expect(page.locator(".st-rank__sub-title")).toContainText("60人");
  await expect(list.nth(0).locator(".st-rank__rank")).toHaveText("1");
  await expect(list.nth(1).locator(".st-rank__rank")).toHaveText("1");
  await expect(list.nth(2).locator(".st-rank__rank")).toHaveText("3");
  await expect(list.nth(0).locator(".st-rank__name")).toHaveAttribute("translate", "no");
  await expect(list.nth(0)).toHaveAttribute("href", "/racer/5000");
  await page.getByRole("button", { name: "次の10人" }).click();
  await expect(list).toHaveCount(60);
  await expect(page.getByText("結果を保証するものではありません")).toBeVisible();
  await expect(page.getByText("日本国内に住む20歳以上")).toBeVisible();
});

test("指標・級・名前の絞り込みで順位表が替わる", async ({ page }) => {
  await mockTables(page, makeRows());
  await page.goto("/racers/st-ranking");
  await page.getByRole("button", { name: "平均ST" }).click();
  await expect(page).toHaveURL(/m=st/);
  await page.getByRole("button", { name: "A1", exact: true }).click();
  await expect(page.locator(".st-rank__row")).toHaveCount(15);
  await page.getByLabel("選手名・登録番号で探す").fill("5004");
  await expect(page.locator(".st-rank__row")).toHaveCount(1);
});

test("表が空のときは0人の順位表を出さず、取得失敗は失敗として出す", async ({ page }) => {
  const mode = await mockTables(page, []);
  await page.goto("/racers/st-ranking");
  await expect(page.getByText("まだ集計していません")).toBeVisible();
  await expect(page.locator(".st-rank__row")).toHaveCount(0);
  mode.fail = true;
  await page.goto("/racers/st-ranking");
  await expect(page.locator(".inline-fetch-error")).toBeVisible();
  await expect(page.getByText("まだ集計していません")).toHaveCount(0);
});
