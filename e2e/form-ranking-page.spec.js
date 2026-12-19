import { test, expect, e2eTodayJST } from "./fixtures.js";

// 直近30走の2連対率ランキング（/racers/form-ranking、docs/design/racer-recent-form/db-draft.md）。
// 表 racer_recent_form は本番に行が無くても動くよう、行を固定する。日付は録画の時刻（e2eTodayJST）からの相対にする。
// 録画は --list の時点では読めないので、日付に触れる物は関数にしてテストの中で呼ぶ
const dayShift = (days) => new Date(Date.parse(`${e2eTodayJST()}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

const row = (id, cls, top2, extra = {}) => ({
  racer_id: id, racer_class: cls, recent_runs: 30, recent_top2: top2, recent_course1: 12, recent_start: dayShift(-60), recent_end: dayShift(-1),
  prev_runs: 150, prev_top2: 60, first_run_date: dayShift(-1500), window_size: 30, prev_days: 365, rule_version: 1, ...extra,
});
function makeRows() {
  // 60人（A1 が15人。A1 は 30走中の2連対が 28 から 1 ずつ下がり、先頭の2人だけ同じ）
  const rows = Array.from({ length: 60 }, (_, i) => row(5000 + i, ["A1", "A2", "B1", "B2"][i % 4], i === 4 ? 28 : 28 - Math.floor(i / 4)));
  // 載せない行: 30走がそろわない・前の1年が90走に届かない・初走から2年たたない
  rows.push(row(6000, "A1", 20, { recent_runs: 25 }), row(6001, "A1", 20, { prev_runs: 60 }), row(6002, "A1", 20, { first_run_date: dayShift(-300) }));
  return rows;
}
const racersOf = (rows) => rows.map((r) => ({ racer_id: r.racer_id, name: `試験 選手${r.racer_id}`, branch: "東京", birth_date: "1990-01-01", registration_period: "100期", hometown: "東京都" }));

// 表の返し方は mode で切り替える（page.unroute は verify-e2e-no-unroute が止める）
async function mockTables(page, tableRows) {
  const racers = racersOf(tableRows);
  const mode = { fail: false };
  await page.route("**/rest/v1/racer_recent_form?*", (route) =>
    mode.fail ? route.fulfill({ status: 500, json: { message: "test failure" } }) : route.fulfill({ json: tableRows }));
  await page.route("**/rest/v1/racer_profiles?*", (route) => route.fulfill({ json: racers }));
  return mode;
}

test("既定は A1。載せない行は数えず、同じ率は同じ順位になる", async ({ page }) => {
  await mockTables(page, makeRows());
  await page.goto("/racers/form-ranking");
  const list = page.locator(".form-rank__row");
  await expect(list).toHaveCount(15);
  await expect(page.locator(".form-rank__lead")).toContainText("A1の15人");
  await expect(list.nth(0).locator(".form-rank__rank")).toHaveText("1");
  await expect(list.nth(0).locator(".form-rank__name")).toHaveAttribute("translate", "no");
  await expect(list.nth(0)).toHaveAttribute("href", "/racer/5000");
  await expect(page.getByRole("button", { name: "A1", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("結果を保証するものではありません")).toBeVisible();
  await expect(page.getByText("日本国内に住む20歳以上")).toBeVisible();
});

test("全級にすると50人ずつ出て、名前で絞り込める", async ({ page }) => {
  await mockTables(page, makeRows());
  await page.goto("/racers/form-ranking");
  await page.getByRole("button", { name: "全体" }).click();
  await expect(page).toHaveURL(/c=all/);
  await expect(page.locator(".form-rank__row")).toHaveCount(50);
  await page.getByRole("button", { name: "次の10人" }).click();
  await expect(page.locator(".form-rank__row")).toHaveCount(60);
  await page.getByLabel("選手名・登録番号で探す").fill("5004");
  await expect(page.locator(".form-rank__row")).toHaveCount(1);
});

test("表が空のときは0人の順位表を出さず、取得失敗は失敗として出す", async ({ page }) => {
  const mode = await mockTables(page, []);
  await page.goto("/racers/form-ranking");
  await expect(page.getByText("まだ集計していません")).toBeVisible();
  await expect(page.locator(".form-rank__row")).toHaveCount(0);
  mode.fail = true;
  await page.goto("/racers/form-ranking");
  await expect(page.locator(".inline-fetch-error")).toBeVisible();
  await expect(page.getByText("まだ集計していません")).toHaveCount(0);
});
