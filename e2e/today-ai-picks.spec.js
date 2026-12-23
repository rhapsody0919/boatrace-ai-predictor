import { test, expect } from "./fixtures.js";

/**
 * トップと /today の「今日の AI予想」（承認モック版14、outer-boats-alert）。
 *   - 各レースに艇番の順の6マス（1着の見込みの%）、いちばん高い艇に枠（表示の%が同じ艇が複数なら枠なし・「ほぼ横並び」）
 *   - 最初は締切の近い3レース＋「残り N R を見る」、締切前/全部・会場の絞り
 *   - 断り（結果を保証しない。投票は日本国内に住む20歳以上は下の共通の断りが1つで受ける）、精度・的中率・回収率を言わない
 *   - 375px で横にはみ出さない
 * 表は DB に依存しないよう outer_alert_predictions と races 等を差し替える。時計は JST 12:00 に固定する。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
// [場, R, 締切, 1着の見込み]
const RACES = [
  [2, 1, "10:40", [0.3, 0.29, 0.08, 0.26, 0.05, 0.02]], // 締切の後
  [3, 5, "12:14", [0.27, 0.23, 0.05, 0.13, 0.18, 0.14]],
  [5, 4, "12:41", [0.2, 0.36, 0.21, 0.12, 0.02, 0.09]], // 最大は2号艇
  [6, 7, "13:08", [0.5, 0.2, 0.1, 0.1, 0.05, 0.05]],
  [7, 2, "13:30", [0.2, 0.2, 0.2, 0.2, 0.1, 0.1]], // 同じ値は小さい艇番に枠
  [8, 9, "14:02", [0.4, 0.3, 0.1, 0.1, 0.05, 0.05]],
];
const PRED = RACES.map(([v, n, , w]) => ({ race_id: rid(v, n), p_win: w, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: null, alert6_band: null }));
const RACE_ROWS = RACES.map(([v, n, t]) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null }));

async function serve(page) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: PRED }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
}

for (const path of ["/", "/today"]) {
  test(`${path}: 6マス・枠・3件と残り・絞り・断り`, async ({ page }) => {
    await serve(page);
    await page.goto(path);
    const card = page.getByTestId("ai-picks");
    await expect(card).toBeVisible({ timeout: 30000 });
    const rows = card.locator('[data-testid="ai-picks-row"]:visible'); // /today は全件を DOM に作り4件目からを hidden にするので、見える行で数える
    // 締切前は12:14以降の5レース。最初は3つ
    await expect(card.getByRole("button", { name: /締切前 5R/ })).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("12:14");
    await expect(rows.nth(0).getByRole("img")).toHaveCount(6);
    await expect(rows.nth(0).getByRole("img").first()).toHaveAttribute("aria-label", "1号艇 1着の見込み 27%（いちばん高い）");
    // 最大は2号艇のレース: 枠は2号艇だけ
    await expect(rows.nth(1).locator(".ai-picks__cell--fav")).toHaveCount(1);
    await expect(rows.nth(1).getByRole("img").nth(1)).toHaveAttribute("aria-label", /（いちばん高い）/);
    // 押すとレース詳細の AI予想タブ
    await expect(rows.nth(0)).toHaveAttribute("href", new RegExp(`/race/${rid(3, 5)}\\?tab=aiPrediction`));
    // 残りを見る → 5つ。丸めた最大が並ぶレースは小数1桁で、枠は小さい艇番の1つ
    await card.getByRole("button", { name: /残り 2R を見る/ }).click();
    await expect(rows).toHaveCount(5);
    // 表示の%が最大と同じ艇が複数（案Z）: 文は「ほぼ横並び」、枠と「（いちばん高い）」は付けない
    await expect(rows.nth(3).getByRole("img").first()).toHaveAttribute("aria-label", "1号艇 1着の見込み 20.0%");
    await expect(rows.nth(3).locator(".ai-picks__cell--fav")).toHaveCount(0);
    await expect(rows.nth(3).locator(".ai-picks__verdict")).toHaveText("1着の見込みはほぼ横並び（1〜4号艇が20.0%）");
    await expect(rows.nth(0).locator(".ai-picks__verdict")).toHaveText("1着の見込みが最も高いのは1号艇（27%）");
    // 全部 → 締切の後も出る。会場の絞り
    await card.getByRole("button", { name: /全部 6R/ }).click();
    await expect(rows).toHaveCount(3);
    await card.getByLabel("会場で絞る").selectOption("5");
    await expect(rows).toHaveCount(1);
    // 断りと、言ってはいけない言葉
    await expect(card.getByTestId("ai-picks-disc")).toContainText("結果を保証するものではありません");
    // 20歳以上の注記は、外枠・新人の下の断り（outer-alert-disc）が1つで受ける（同じ文を並べない）
    await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
    await expect(card).not.toContainText(/的中率|回収率|精度/);
  });
}

test("375px: 6マスが横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await serve(page);
  await page.goto("/today");
  const card = page.getByTestId("ai-picks");
  await expect(card.locator('[data-testid="ai-picks-row"]:visible').first()).toBeVisible({ timeout: 30000 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
  const cardBox = await card.boundingBox();
  for (const cell of await card.locator(".ai-picks__row:visible .ai-picks__cell").all()) {
    const b = await cell.boundingBox();
    expect(b.x + b.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 1);
  }
});

test("朝の予想の前（0件）・取得の失敗でも、失敗や朝を出し、共通の断り（20歳以上）は欠けない", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DATE}T23:00:00Z`)); // JST 08:00（朝の予想の前）
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.goto("/today");
  await expect(page.getByTestId("ai-picks-empty")).toContainText("朝（8時ごろ）に出ます", { timeout: 30000 });
  // 0件でも、ほかの節（外枠・新人）と共通の断り（20歳以上）は出る
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます", { timeout: 30000 });
  await expect(page.getByTestId("outer-rookie-today")).toBeVisible();
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.reload();
  await expect(page.getByTestId("ai-picks")).toContainText("読み込めませんでした", { timeout: 30000 });
  // 取得が throw しても、共通の断り（20歳以上）は欠けない（断りの欠けは P0）
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます", { timeout: 30000 });
});

// 入口の計測（spec §8）: 「AI予想の仕組みを見る ›」を押すと ai_page_entry_click が link_source つきで1回送られる（/today は today、トップは top）
for (const [path, source] of [["/today", "today"], ["/", "top_picks"]]) {
  test(`${path}: 「AI予想の仕組みを見る」を押すと link_source=${source} が送られる`, async ({ page }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await serve(page);
    await page.goto(path);
    const link = page.getByTestId("ai-picks-disc").getByRole("link", { name: /AI予想の仕組みを見る/ });
    await expect(link).toBeVisible({ timeout: 30000 });
    await link.click();
    await expect(page).toHaveURL(/\/ai-prediction$/);
    const events = await page.evaluate(() =>
      window.__events.filter((e) => e[0] === "event" && e[1] === "ai_page_entry_click").map((e) => e[2]),
    );
    expect(events).toEqual([{ link_source: source }]);
  });
}
