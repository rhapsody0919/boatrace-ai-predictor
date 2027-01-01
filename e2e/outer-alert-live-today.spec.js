import { test, expect } from "./fixtures.js";
import { BEFORE, RACE_ID, serve } from "./outer-alert-live-mock.js";

/** /today の5・6号艇アラートの一覧の、朝と展示後の印（?outer_live=1 は旗が切の間の内部確認） */

test.describe.configure({ timeout: 120_000 });

const today = (page) => page.getByTestId("outer-alert-today");
const liveOnly = (page) => page.getByTestId("outer-alert-live-only");

test("旗が切れていれば outer_alert_live を読まず、一覧は今のまま", async ({ page }) => {
  const asked = await serve(page, { date: BEFORE });
  await page.goto("/today");
  await expect(today(page)).toContainText("アラート 1件", { timeout: 30000 });
  await expect(today(page)).toContainText("過去のアラートの3着以内（見込みが同程度）");
  await expect(page.getByTestId("outer-alert-marks")).toHaveCount(0);
  await expect(page.getByTestId("value-tag")).toHaveCount(0);
  await expect(liveOnly(page)).toHaveCount(0);
  await expect(today(page)).not.toContainText("展示後アラート");
  expect(asked).toEqual([]);
});

test("朝と展示後だけの艇は締切順の1つの一覧で、率は行に出さず一覧の下に1回", async ({ page }) => {
  await serve(page);
  await page.goto("/today?outer_live=1");
  await expect(today(page).getByTestId("outer-alert-marks").first()).toContainText("展示後", { timeout: 30000 });
  await expect(today(page)).toContainText("アラート 2件（朝 1・展示後に付いた 1）");
  const rows = today(page).locator(".outer-alert__row");
  await expect(rows).toHaveCount(2);
  await expect(liveOnly(page)).toHaveCount(0);
  // 締切順の1つの一覧（同じレースは艇番の順）
  await expect(rows.nth(0).getByTestId("outer-alert-boat")).toHaveAttribute("aria-label", "5号艇");
  await expect(rows.nth(1).getByTestId("outer-alert-boat")).toHaveAttribute("aria-label", "6号艇");
  await expect(today(page)).toContainText("展示後に外れた 1件");
  await expect(today(page).getByTestId("outer-alert-marks").filter({ hasText: "展示後 なし" })).toHaveCount(1);
  for (const row of await rows.all()) await expect(row).not.toContainText("%");
  await expect(today(page)).not.toContainText("1,961件中1,339件");
  // 艇ごとに1行
  await expect(today(page).locator(".outer-alert__live-source p")).toContainText([
    "過去の展示後アラートの3着以内",
    "5号艇 73%（5,413件中3,940件）",
    "6号艇 68%（5,540件中3,791件）",
  ]);
  await expect(today(page)).toContainText("全部の5号艇の3着以内 38%");
  await expect(today(page)).toContainText("2024年1月〜2025年12月2日の過去レース・6艇の展示タイムあり");
});

test("朝も展示後もありの行は展示後の成績を出し、朝の実績は出さない", async ({ page }) => {
  await serve(page, { live: "both" });
  await page.goto("/today?outer_live=1");
  await expect(today(page)).toContainText("5,540件中3,791件", { timeout: 30000 });
  await expect(today(page)).not.toContainText("1,961件中1,339件");
});

test("朝のアラートが0件でも、展示後だけがあれば「ありません」と言わず、締切の後は着を出す", async ({ page }) => {
  const results = [{ race_id: RACE_ID, rank1: 1, rank2: 5, rank3: 3, rank4: 2, rank5: 4, rank6: 6 }];
  await serve(page, { morningAlert: false, startTime: "10:00", results });
  await page.goto("/today?outer_live=1");
  await expect(today(page)).toContainText("アラート 1件（朝 0・展示後に付いた 1）", { timeout: 30000 });
  await expect(today(page).getByTestId("outer-alert-result")).toContainText("2着");
  await expect(today(page)).not.toContainText("今日はアラートのレースがありません");
});

test("AI予想ページのアラートの行は、旗が入ると「朝」を付ける", async ({ page }) => {
  await serve(page, { date: BEFORE });
  await page.goto("/ai-prediction");
  const list = page.getByTestId("ai-pred-today-list");
  await expect(list.getByRole("listitem")).toHaveCount(1, { timeout: 30000 });
  await expect(list.getByTestId("value-tag")).toHaveCount(0);
  await serve(page);
  await page.goto("/ai-prediction?outer_live=1");
  await expect(list.getByTestId("value-tag")).toHaveText("朝", { timeout: 30000 });
});

test("展示の前の行の過去の成績は、大きい数字にせず呼び名と同じ行に出す", async ({ page }) => {
  await serve(page, { live: false, exhibition: false });
  await page.goto("/today?outer_live=1");
  const row = today(page).locator(".outer-alert__row");
  await expect(row.locator(".outer-alert__past")).toContainText(/過去の朝のアラートの3着以内（見込みが同程度） \d+%（1,961件中1,339件）/, { timeout: 30000 });
  await expect(row.locator(".outer-alert__pct")).toHaveCount(0);
});

test("欠場のレースは展示後の値を使わず、全部の艇の割合は成績の段に出す", async ({ page }) => {
  await serve(page, { absentBoat: 2 });
  const liveRead = page.waitForResponse((r) => r.url().includes("/outer_alert_live"), { timeout: 30000 });
  await page.goto("/today?outer_live=1");
  await liveRead;
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  await page.waitForLoadState("networkidle");
  await expect(today(page).getByTestId("outer-alert-marks")).toHaveCount(0);
});

test("展示後の成績を出す時は、全部の艇の割合を断りの行に置かない", async ({ page }) => {
  await serve(page);
  await page.goto("/today?outer_live=1");
  await expect(today(page).locator(".outer-alert__live-source").last()).toContainText("全部の5号艇の3着以内 38%・6号艇 30%", { timeout: 30000 });
  await expect(today(page).locator(".outer-alert__notbuy")).toHaveText("買い目ではありません。");
});

test("展示の前は「朝のアラート」と書き、外れた件数は出さない", async ({ page }) => {
  await serve(page, { live: false });
  await page.goto("/today?outer_live=1");
  await expect(today(page)).toContainText("朝のアラート 1件", { timeout: 30000 });
  await expect(today(page)).not.toContainText("展示後に外れた");
});

test("締切の後は、朝の艇と展示後の艇を合わせて確定の件数を書く", async ({ page }) => {
  const results = [{ race_id: RACE_ID, rank1: 1, rank2: 5, rank3: 3, rank4: 2, rank5: 4, rank6: 6 }];
  await serve(page, { startTime: "10:00", results });
  await page.goto("/today?outer_live=1");
  await expect(today(page)).toContainText("締切を過ぎた2件のうち、確定 2件中1件", { timeout: 30000 });
});

test("欠場の艇がいるレースの朝の行は、展示後は計算なしと書く", async ({ page }) => {
  await serve(page, { absentBoat: 2 });
  await page.goto("/today?outer_live=1");
  await expect(today(page).getByTestId("outer-alert-nocalc")).toHaveText("計算なし（2号艇が欠場）", { timeout: 30000 });
});

test("トップは成績の段を出さず、展示後に付いた件数を入口に添える", async ({ page }) => {
  await serve(page);
  await page.goto("/?outer_live=1");
  await expect(today(page)).toContainText("展示後に付いた 1件", { timeout: 30000 });
  await expect(today(page).locator("a.outer-alert__more")).toHaveText("全件と今日の確定分は「今日のデータ」へ ›");
  await expect(today(page)).not.toContainText("過去の展示後アラートの3着以内");
});

test("展示の前の行には、欠場の表示を出さない", async ({ page }) => {
  await serve(page, { live: false, exhibition: false });
  await page.goto("/today?outer_live=1");
  await expect(today(page).locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  await page.waitForLoadState("networkidle");
  await expect(today(page).getByTestId("outer-alert-nocalc")).toHaveCount(0);
  await expect(today(page)).not.toContainText("欠場");
});

test("トップは全部の艇の割合を出す", async ({ page }) => {
  await serve(page);
  await page.goto("/?outer_live=1");
  await expect(today(page).locator(".outer-alert__notbuy")).toContainText("全部の5号艇の3着以内 38%・6号艇 30%", { timeout: 30000 });
});

test("朝が0件の日も、トップに /today への入口がある", async ({ page }) => {
  await serve(page, { morningAlert: false });
  await page.goto("/?outer_live=1");
  const link = today(page).locator("a.outer-alert__more");
  await expect(today(page)).toContainText("展示後に付いた 1件", { timeout: 30000 });
  await expect(today(page)).toContainText("朝のアラート 0件");
  await expect(link).toHaveAttribute("href", "/today#outer-alert");
});

test("展示後の読みに失敗した時は、そう書く", async ({ page }) => {
  await serve(page, { fail: true });
  await page.goto("/today?outer_live=1");
  await expect(today(page)).toContainText("展示後のアラートを読み込めませんでした", { timeout: 30000 });
});

test("トップの展示後に付いた件数は、中止のレースを引く", async ({ page }) => {
  await serve(page, { morningAlert: false });
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: RACE_ID, venue_code: 9, race_number: 5, start_time: "23:50:00", cancellation_status: "confirmed" }] }),
  );
  await page.goto("/?outer_live=1");
  await expect(today(page)).toContainText("今日はアラートのレースがありません", { timeout: 30000 });
  await expect(today(page)).not.toContainText("展示後に付いた");
});

test("旗が切の時の過去の成績は、360px で2行のまま", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await serve(page, { date: BEFORE });
  await page.goto("/today");
  const past = today(page).locator(".outer-alert__past");
  await expect(past).toContainText("1,961件中1,339件", { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  const lines = await past.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top / 4))).size;
  });
  expect(lines).toBe(2);
});
