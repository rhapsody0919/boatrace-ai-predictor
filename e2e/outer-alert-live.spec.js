import { test, expect } from "./fixtures.js";
import { BEFORE, BEFORE_ID, DATE, RACE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * レース詳細の「展示後の予想」のカードと、5・6号艇アラートの「朝」「展示後」の印（outer_alert_live、ADR-0117「画面」と追記）。
 * ?outer_live=1 は旗が切の間の内部確認。
 *   - 開始日より前のレースは outer_alert_live を読まず、今のまま
 *   - 展示後の行があれば項目名と値のカード（朝との差は出さない）。無ければ「朝の予想」の印と「展示後の予想｜計算前」
 *   - 展示の発表前・記録なし・欠場・1R・読み取りの失敗。待ちの間だけタブに戻った時に読み直す
 */

test.describe.configure({ timeout: 120_000 });

const openTab = (page, raceId = RACE_ID, q = "&outer_live=1") => page.goto(`/race/${raceId}?tab=aiPrediction${q}`);
const card = (page) => page.getByTestId("oalv");
const forecast = (page) => page.getByTestId("oalv-forecast");
const win1 = (page) => page.getByTestId("oapc-finish").locator(".oapc-row").first().locator(".oapc-win");
const tag = (page) => page.getByTestId("oapc-finish").getByTestId("value-tag");
const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("旗が切れていれば outer_alert_live を読まず、今のまま", async ({ page }) => {
  const asked = await serve(page, { date: BEFORE });
  await openTab(page, BEFORE_ID, "");
  await expect(win1(page)).toHaveText("60%", { timeout: 30000 });
  await expect(page.getByTestId("oaba")).toContainText("このレースのアラート");
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId("outer-alert-marks")).toHaveCount(0);
  await expect(page.getByTestId("value-tag")).toHaveCount(0);
  await comeBack(page);
  expect(asked).toEqual([]);
});

test("展示後の行があれば項目名と値のカードと、朝と展示後の印", async ({ page }) => {
  await serve(page);
  await openTab(page);
  await expect(card(page)).toContainText("展示後の予想", { timeout: 30000 });
  await expect(page.getByTestId("oalv-boat-3")).toContainText("6.64");
  await expect(page.getByTestId("oalv-boat-3")).toContainText("－1位1位");
  await expect(card(page)).toContainText("展示タイム順位");
  await expect(card(page)).toContainText("前々走前走今回");
  await expect(card(page)).toContainText("展示進入枠なり");
  await expect(card(page)).toContainText("スタート展示F3");
  await expect(page.getByTestId("oalv-table-tailWindSashi")).toContainText("追い風2〜3m10.5%");
  await expect(page.getByTestId("oalv-table-tailWindSashi")).toContainText("4Rの風追い風4m・波3cm");
  await expect(page.getByTestId("oalv-table-fastestTurn")).toContainText("14.0%");
  await expect(forecast(page)).toContainText("45%");
  await expect(forecast(page)).not.toContainText("計算前");
  await expect(forecast(page)).toContainText("1着の見込み（AI）展示後");
  await expect(card(page)).toContainText("1着の見込みの的中率集計前");
  for (const word of ["上がった", "下がった", "→"]) await expect(card(page)).not.toContainText(word);
  // 朝の予想は畳まず、展示後の値のすぐ下に1行
  await expect(forecast(page).locator("summary")).toHaveCount(0);
  await expect(forecast(page).locator(".oalv-win--morning")).toContainText("60%");
  await expect(forecast(page).locator(".oalv-win--morning")).toContainText("朝の予想");
  await expect(win1(page)).toHaveText("45%");
  await expect(tag(page)).toHaveText("展示後");
  // 成績は展示後にありの艇の欄の中だけ。なしの艇には出さず、朝の実績も出さない
  await expect(page.getByTestId("oaba-6")).toContainText("展示後 なし");
  await expect(page.getByTestId("oaba-6")).not.toContainText("%");
  await expect(page.getByTestId("oaba-5")).toContainText("朝 なし");
  await expect(page.getByTestId("oaba-5")).toContainText("展示後 あり");
  await expect(page.getByTestId("oaba-5")).toContainText("過去の展示後アラートの3着以内73%5,413件中3,940件");
  await expect(page.getByTestId("oaba-5")).toContainText("全部の5号艇の3着以内38%");
  await expect(page.getByTestId("oaba")).toContainText("このレースのアラート");
  await expect(page.getByTestId("oaba")).toContainText("3着以内の見込みで付くアラート");
  await expect(page.getByTestId("oalv-table-tailWindSashi").locator("em")).toHaveText("追い風4m");
  await expect(page.getByTestId("oaba")).toContainText("2024年1月〜2025年12月2日の過去レース・6艇の展示タイムあり");
  // 断りはカードのいちばん下に1回
  await expect(page.getByTestId("oalv").locator(".oalv-disc")).toContainText("20歳以上");
  await page.getByTestId("oaba").getByRole("button").first().click();
  await expect(page.getByText("基準以上の艇。買い目ではありません", { exact: false }).first()).toBeVisible();
});

test("朝も展示後もありの艇にも朝の実績は出さない", async ({ page }) => {
  await serve(page, { live: "both" });
  await openTab(page);
  await expect(page.getByTestId("oaba-6")).toContainText("過去の展示後アラートの3着以内68%5,540件中3,791件", { timeout: 30000 });
  await expect(page.getByTestId("oaba-6")).toContainText("全部の6号艇の3着以内30%");
  await expect(page.getByTestId("oaba")).not.toContainText("1,961件中1,339件");
});

test("直前情報にこのレースの風があればそれを出し、計算の風は「?」に書く", async ({ page }) => {
  await serve(page, { weather: { windSpeed: 5, windDirection: "北", waveHeight: 7 } });
  await openTab(page);
  await expect(card(page)).toContainText("展示タイム順位", { timeout: 30000 });
  await expect(card(page)).not.toContainText("4Rの風");
  await card(page).locator("h3 button").first().click(); // 1つ目はカードの題の「?」（2つ目は中のアラートの「?」）
  await expect(page.getByText("展示後の予想の風は4Rの時の値", { exact: false })).toBeVisible();
});

test("展示後の行が無ければ朝の値で、戻った時に読み直す", async ({ page }) => {
  const asked = await serve(page, { live: false });
  await openTab(page);
  await expect(card(page)).toContainText("朝の予想", { timeout: 30000 });
  await expect(page.getByTestId("oalv-boat-3")).toContainText("6.64");
  await expect(forecast(page)).toContainText("60%");
  await expect(forecast(page)).toContainText("展示後の予想計算前");
  await expect(forecast(page).locator("summary")).toHaveCount(0);
  await expect(tag(page)).toHaveText("朝");
  await expect(page.getByTestId("outer-alert-marks")).toHaveCount(0);
  const before = asked.length;
  await comeBack(page);
  await expect.poll(() => asked.length).toBeGreaterThan(before);
});

test("展示の前は、体重だけの行があっても「発表前」", async ({ page }) => {
  await serve(page, { live: false, exhibition: "preRace" });
  await openTab(page);
  await expect(card(page)).toContainText("展示タイム発表前", { timeout: 30000 });
  await expect(card(page)).not.toContainText("計測なし");
  await expect(page.getByTestId("oalv-boat-1")).toHaveCount(0);
});

test("締切の後で展示の行が無ければ「記録なし」で、読み直さない", async ({ page }) => {
  const asked = await serve(page, { live: false, exhibition: false, startTime: "10:00" });
  await openTab(page);
  await expect(card(page)).toContainText("展示タイム記録なし", { timeout: 30000 });
  await expect(forecast(page)).toContainText("展示後の予想計算なし");
  const before = asked.length;
  await comeBack(page);
  await page.waitForTimeout(500);
  expect(asked.length).toBe(before);
});

test("欠場の艇は値を出さず、朝の予想には欠場艇を含むと書く。1R は風の表を出さない", async ({ page }) => {
  const first = `${DATE}-09-01`;
  await serve(page, { raceId: first, live: false, absentBoat: 4 });
  await openTab(page, first);
  await expect(page.getByTestId("oalv-boat-4")).toContainText("欠場", { timeout: 30000 });
  await expect(card(page)).toContainText("欠場4");
  await expect(forecast(page)).toContainText("朝の予想（欠場艇を含む）");
  await expect(forecast(page)).toContainText("展示後の予想計算なし（欠場）");
  await expect(page.getByTestId("oalv-table-tailWindSashi")).toHaveCount(0);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish.locator(".oapc-row").nth(3)).toContainText("欠場");
  await expect(finish.locator(".oapc-row").nth(3)).not.toContainText("%");
  await expect(finish.getByTestId("value-tag")).toHaveText("朝の予想（欠場艇を含む）");
  await expect(page.getByTestId("oapc-first-second").locator("button.oapc-c")).toHaveCount(20);
  // 3連単は欠場艇を含む組を外し、合計や100%を出さない
  const tri = page.locator(".oapc-card--all");
  await expect(tri.getByTestId("oapc-top").locator(".c").filter({ hasText: "4" })).toHaveCount(0);
  await expect(tri.locator(".oapc-all li").filter({ has: page.locator("b") })).toHaveCount(60);
  await expect(tri).toContainText("3連単の60通り");
  await expect(tri).not.toContainText("合計");
  await expect(tri).not.toContainText("100%");
});

test("読み取りの失敗は失敗を出し、値は朝の予想", async ({ page }) => {
  await serve(page, { fail: true });
  await openTab(page);
  await expect(page.getByText("展示後の予想を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(card(page)).toContainText("朝の予想");
  await expect(win1(page)).toHaveText("60%");
});

const after = (page, a, b) =>
  page.evaluate(([x, y]) => Boolean(document.querySelector(x).compareDocumentPosition(document.querySelector(y)) & Node.DOCUMENT_POSITION_FOLLOWING), [a, b]);
const at = (id) => `[data-testid="${id}"]`;

test("並びは展示の表 → このレースのアラート → 率の小さい表 → 1着の見込み", async ({ page }) => {
  await serve(page);
  await openTab(page);
  await expect(card(page).getByTestId("oaba")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("oalv-table-fastestTurn")).toBeVisible();
  expect(await after(page, at("oalv-boat-6"), at("oaba"))).toBe(true);
  expect(await after(page, at("oaba"), at("oalv-table-tailWindSashi"))).toBe(true);
  expect(await after(page, at("oalv-table-tailWindSashi"), at("oalv-forecast"))).toBe(true);
});

test("旗が切れていれば、アラートはカードの中に移らず、着順の見込みのすぐ前のまま", async ({ page }) => {
  await serve(page, { date: BEFORE });
  await openTab(page, BEFORE_ID, "");
  await expect(page.getByTestId("oaba")).toBeVisible({ timeout: 30000 });
  await expect(card(page)).toHaveCount(0);
  expect(await after(page, at("oaba"), at("oapc-finish"))).toBe(true);
  expect(await page.getByTestId("oaba").evaluate((el) => el.nextElementSibling?.id)).toBe("ai-prediction-finish");
});
