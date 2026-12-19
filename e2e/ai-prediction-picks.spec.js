import { test, expect } from "./fixtures.js";
import { picksOfDay } from "../src/pure/aiTabPicks.js";
import { TRIFECTA_ORDER } from "../src/pure/outerAlertTrifecta.js";

/**
 * /ai-prediction の「当たった割合」の表（オーナー承認 12/18）。
 *   - outer_alert_daily.picks の日ごとの件数を足し、期間・日数・レース数と、5つの行（本命の1着・2着以内・3着以内、2連単1組、3連単1通り）を出す
 *   - 数字の直後に「つまり、〜」の文が行ごとにある。件数の少ない日は母数を添える。picks が無い日は飛ばす
 * outer_alert_daily は差し替える。時計は JST 12:00 に固定する。
 */

test.describe.configure({ timeout: 120_000 });

const prediction = {
  p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1],
  p_top2: [0.5, 0.4, 0.3, 0.3, 0.3, 0.3],
  p_top3: [0.6, 0.5, 0.5, 0.4, 0.4, 0.4],
  p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120),
  model_version: "m1",
};
const picks = (races) => picksOfDay(Array.from({ length: races }, () => ({ finishOrder: [1, 2, 3, 4, 5, 6], prediction })));
const boats = { 5: { all_n: 1, all_top3: 1, alert_n: 1, alert_top3: 1 }, 6: { all_n: 1, all_top3: 1, alert_n: 1, alert_top3: 1 } };
const DAILY = [
  { race_date: "2026-12-12", boats, alerts: [], picks: picks(150) },
  { race_date: "2026-12-11", boats, alerts: [], picks: picks(37) },
  { race_date: "2026-12-09", boats, alerts: [], picks: null },
];

test("当たった割合: 期間・レース数・5つの行・つまりの文・件数の少ない日の母数", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
  await page.goto("/ai-prediction");
  const card = page.getByTestId("ai-pred-picks");
  await expect(card).toContainText("12/11〜12/12の2日分・187レース", { timeout: 30000 });
  await expect(card.getByTestId("ai-pred-picks-fav-win")).toContainText("187回");
  await expect(card.getByTestId("ai-pred-picks-fav-win")).toContainText("1号艇を選び続けた場合: 100%");
  await expect(card.getByTestId("ai-pred-picks-exacta")).toContainText("無作為に選んだ場合（30組から1つ）: 3.3%");
  await expect(card.getByTestId("ai-pred-picks-trifecta")).toContainText("無作為に選んだ場合（120通りから1つ）: 0.8%");
  const tsumari = card.getByTestId("ai-pred-picks-tsumari");
  await expect(tsumari).toHaveCount(5);
  await expect(tsumari.first()).toHaveText(/^つまり、本命はほぼ毎回1着に来ていて、1号艇を選び続けた場合との差ははっきりしません。$/);
  await expect(card.getByTestId("ai-pred-picks-note")).toContainText("本命は、AI予想タブで1着の見込みが最も高い艇です");
  await expect(card.getByTestId("ai-pred-picks-trifecta").locator("td").first()).toBeVisible();
  await expect(card).toContainText("件数の少ない日（12/11は37レース）も含めています");
  await expect(card).toContainText("結果を保証するものではありません");
});

for (const width of [375, 1440]) {
  test(`${width}px: 表は5行とも見え（高さの制限・横にはみ出しが無い）、数字の文は各行の直後にある`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2026-12-13T03:00:00Z"));
    await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
    await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
    await page.goto("/ai-prediction");
    const wrap = page.getByTestId("ai-pred-picks").locator(".ai-pred__tablewrap");
    await expect(wrap).toBeVisible({ timeout: 30000 });
    const m = await wrap.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth }));
    expect(m.sh, "縦に隠れる行が無い").toBeLessThanOrEqual(m.ch + 1);
    expect(m.sw, "横にはみ出さない").toBeLessThanOrEqual(m.cw + 1);
    // 行の名前が語の途中で折れない（1行目の高さが1〜2行分に収まる）
    const nameBox = await page.getByTestId("ai-pred-picks-trifecta").locator("td").first().boundingBox();
    expect(nameBox.height, "行の名前が折れていない").toBeLessThan(width === 375 ? 60 : 90);
    // つまりの文は、同じ tbody の中で数字の行のすぐ後ろ
    const order = await page.getByTestId("ai-pred-picks-fav-win").locator("tr").evaluateAll((rows) => rows.map((r) => r.className));
    expect(order).toEqual(["", "ai-pred__tsumari"]);
  });
}

test("当たった割合: picks がまだ無ければ「まだ出ていません」", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-picks")).toContainText("当たった割合の集計はまだ出ていません", { timeout: 30000 });
});
