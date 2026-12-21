import { test, expect } from "./fixtures.js";

// 決まり手別の1着率ランキング（/racers/technique-ranking、docs/design/racer-technique-ranking/db-draft.md）。
// 表 racer_course_technique_stats は本番に値が入っていなくても動くよう、行を固定する
const row = (id, course, runs, makuri, makurizashi = 0, sashi = 0) => ({
  racer_id: id, course, runs_365: runs, makuri_365: makuri, makurizashi_365: makurizashi, sashi_365: sashi, window_end: "2026-12-18",
});
function makeRows() {
  // 30人: まくりは2コース（走100）の1着が 30 から 1 ずつ下がる。先頭の2人は同じ率。差しは3コース、まくり差しは4コースに少し
  const rows = [];
  for (let i = 0; i < 30; i++) {
    const wins = i === 1 ? 30 : 30 - i;
    rows.push(row(5000 + i, 2, 100, Math.min(wins, 30), 0, 0), row(5000 + i, 3, 100, 0, 5, Math.min(wins, 30)), row(5000 + i, 4, 100, 0, 8, 0));
  }
  // 載せない選手: コース群の走が90に届かない
  rows.push(row(6000, 2, 50, 20, 0, 0));
  return rows;
}
const racersOf = (rows) => [...new Set(rows.map((r) => r.racer_id))].map((id) => ({ racer_id: id, name: `試験 選手${id}`, branch: "東京", birth_date: "1990-01-01", registration_period: "100期", hometown: "東京都" }));

// 表の返し方は mode で切り替える（page.unroute は verify-e2e-no-unroute が止める）
async function mockTables(page, tableRows) {
  const racers = racersOf(tableRows.length ? tableRows : [row(1, 1, 0, 0)]);
  const mode = { fail: false };
  await page.route("**/rest/v1/racer_course_technique_stats?*", (route) =>
    mode.fail ? route.fulfill({ status: 500, json: { message: "test failure" } }) : route.fulfill({ json: tableRows }));
  await page.route("**/rest/v1/racer_profiles?*", (route) => route.fulfill({ json: racers }));
  return mode;
}

test("3つの決まり手が並び、上位20人まで・同じ率は同じ順位・載せない選手は出ない", async ({ page }) => {
  await mockTables(page, makeRows());
  await page.goto("/racers/technique-ranking");
  const makuri = page.locator(".tech-rank__col").nth(0);
  await expect(page.locator(".tech-rank__col")).toHaveCount(3);
  await expect(makuri.locator(".tech-rank__row")).toHaveCount(20);
  await expect(makuri.locator(".tech-rank__rank").nth(0)).toHaveText("1");
  await expect(makuri.locator(".tech-rank__rank").nth(1)).toHaveText("1");
  await expect(makuri.locator(".tech-rank__rank").nth(2)).toHaveText("3");
  await expect(makuri.locator(".tech-rank__name").nth(0)).toHaveAttribute("translate", "no");
  await expect(makuri.locator(".tech-rank__row").nth(0)).toHaveAttribute("href", "/racer/5000");
  await expect(makuri.getByText("300走中30走").first()).toBeVisible();
  await expect(page.locator(".tech-rank__avg").first()).toContainText("全国");
  await expect(page.getByText("結果を保証するものではない")).toBeVisible();
  await expect(page.locator(".tech-rank__jump a")).toHaveText(["まくり", "まくり差し", "差し"]);
  await expect(page.locator(".tech-rank__jump a").nth(2)).toHaveAttribute("href", "#tech-sashi");
  await expect(page.getByText("日本国内に住む20歳以上")).toBeVisible();
});

test("値が空のときは順位を出さず、取得失敗は失敗として出す", async ({ page }) => {
  const mode = await mockTables(page, []);
  await page.goto("/racers/technique-ranking");
  await expect(page.getByText("まだ集計していません")).toBeVisible();
  await expect(page.locator(".tech-rank__row")).toHaveCount(0);
  mode.fail = true;
  await page.goto("/racers/technique-ranking");
  await expect(page.locator(".inline-fetch-error")).toBeVisible();
  await expect(page.getByText("まだ集計していません")).toHaveCount(0);
});
