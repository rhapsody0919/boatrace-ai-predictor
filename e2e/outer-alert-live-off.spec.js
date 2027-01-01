// 展示後の予想（ADR-0117）の開始日より前は（旗が切の時と同じで）、レース詳細・/today・/ai-prediction が outer_alert_live を読まず、展示後の表示も出さない
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const RACE_ID = "2026-09-22-09-01";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i, name: `テスト選手${i}`, grade: "B1", age: 30, winRate: 5.0, localWinRate: 5.0,
  motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35,
}));
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) => [1, 2, 3, 4, 5, 6].flatMap((j) =>
  (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))));
const W = [0.71, 0.05, 0.1, 0.11, 0.02, 0.01];
const TRI = ORDER.map(([i, j, k]) => W[i - 1] * (W[j - 1] / (1 - W[i - 1])) * (W[k - 1] / (1 - W[i - 1] - W[j - 1])));
const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
const ROW = {
  race_id: RACE_ID, racer_ids: [4001, 4002, 4003, 4004, 4005, 4006], p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b), p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, null, null, null], p_trifecta: TRI,
  alert5_band: null, alert6_band: null, model_version: "outer_alert_v2",
};
const open = async (page, result = null) => {
  // 画面の開始日より前の時刻に固定する（旗の値にも、今日の日付にも依らない）
  await page.clock.setFixedTime(new Date("2026-09-22T03:00:00Z"));
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  const edgeData = {
    generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    races: [{ raceId: RACE_ID, venueCode: 9, venue: "津", raceNumber: 1, startTime: "10:50", raceGrade: "一般",
      raceStage: "予選", cancellationStatus: null, entries, predictions: null, exhibitionData: [], result }],
  };
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? ROW : [ROW] });
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer=1`);
  await expect(page.getByTestId("oapc-finish")).toBeVisible({ timeout: 60000 });
};

test("旗が切れていれば outer_alert_live を読まず、展示後の表示も出さない", async ({ page }) => {
  const asked = [];
  page.on("request", (r) => r.url().includes("outer_alert_live") && asked.push(r.url()));
  const none = async () => {
    for (const id of ["oalv", "outer-alert-marks", "value-tag"]) await expect(page.getByTestId(id)).toHaveCount(0);
  };
  await open(page);
  await none();
  await page.goto("/today");
  await page.waitForLoadState("networkidle");
  await none();
  await page.goto("/ai-prediction");
  await page.waitForLoadState("networkidle");
  await none();
  expect(asked).toEqual([]);
});
