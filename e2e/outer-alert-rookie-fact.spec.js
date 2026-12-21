import { test, expect } from "./fixtures.js";

/**
 * AI予想タブの新人の事実の1行と注（outer-boats-alert spec FR-4、オーナー決定 2026-12-10「事実の1行＋注」、
 * docs/design/outer-boats-alert/mock/approved.md の wording-editor を通した文）。
 *   - 新人の艇（p_top3_rookie がある艇）の行の下に「記録上n走・3着以内 当月途中 N走中n回・前月 N'走中n'回」（rookie_daily。「n/N」は日付に読めるので使わない）
 *   - 新人の1行を出したときだけ、欄の末尾に注1行。新人がいなければ rookie_daily を読まない。行がまだ無ければ注も出さない
 *   - rookie_daily の失敗は「データなし」にせず失敗を出す（見込みはそのまま出す）
 * 表はまだ空なので、DB に依存しないよう outer_alert_predictions・rookie_daily と予想の API を差し替える。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-09-22";
const RACE_ID = `${DATE}-09-01`;
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    {
      raceId: RACE_ID,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "一般",
      raceStage: "予選",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

const W = [0.4, 0.2, 0.15, 0.12, 0.08, 0.05];
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) =>
  [1, 2, 3, 4, 5, 6].flatMap((j) => (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))),
);
const TRI = ORDER.map(([i]) => W[i - 1] / 20);
const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
// 4号艇（登番 5101）が新人
const ROW = {
  race_id: RACE_ID,
  racer_ids: [4001, 4002, 4003, 5101, 4005, 4006],
  p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b),
  p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, 0.41, null, null],
  p_trifecta: TRI,
  alert5_band: null,
  alert6_band: null,
  model_version: "outer_alert_v2",
};
const ROOKIE = {
  racer_id: 5101,
  runs_before: 84,
  monthly_top3: [
    { m: "2026-08", n: 30, top3: 5 },
    { m: "2026-09", n: 21, top3: 4 },
  ],
};
const NOTE = "新人の行の走数と3着以内は、前日までの記録にある走だけで出しています。";

async function serve(page, { row = ROW, rookieFail = false, rookieRows = [ROOKIE] } = {}) {
  const seen = { rookie: 0 };
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? row : [row] });
  });
  await page.route("**/rest/v1/rookie_daily*", (route) => {
    seen.rookie += 1;
    const u = new URL(route.request().url());
    expect(u.searchParams.get("race_date")).toBe(`eq.${DATE}`);
    expect(u.searchParams.get("racer_id")).toBe("in.(5101)");
    if (rookieFail) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({ json: rookieRows });
  });
  return seen;
}

const open = (page) => page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer=1`);

test("新人の艇の行の下に事実の1行、欄の末尾に注", async ({ page }) => {
  await serve(page);
  await open(page);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish).toBeVisible({ timeout: 30000 });
  const rows = finish.locator(".oapc-row");
  // レースの日は 2026-09-22。当月は途中、前の月まで。それより古い月は出さない
  await expect(rows.nth(3).locator(".oapc-rk")).toHaveText("記録上84走・3着以内 9月途中 21走中4回・8月 30走中5回");
  await expect(finish.locator(".oapc-rk")).toHaveCount(1);
  await expect(finish.getByText(NOTE)).toBeVisible();
});

test("新人がいなければ rookie_daily を読まず、注も出さない", async ({ page }) => {
  const seen = await serve(page, { row: { ...ROW, p_top3_rookie: Array(6).fill(null) } });
  await open(page);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish).toBeVisible({ timeout: 30000 });
  await expect(finish.locator(".oapc-rk")).toHaveCount(0);
  await expect(finish.getByText(NOTE)).toHaveCount(0);
  expect(seen.rookie).toBe(0);
});

test("rookie_daily に行がまだ無ければ（朝の生成の前）、1行も注も出さない", async ({ page }) => {
  const seen = await serve(page, { rookieRows: [] });
  await open(page);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish).toBeVisible({ timeout: 30000 });
  await expect.poll(() => seen.rookie).toBeGreaterThan(0);
  await expect(finish.locator(".oapc-rk")).toHaveCount(0);
  await expect(finish.getByText(NOTE)).toHaveCount(0);
});

test("rookie_daily の失敗は失敗を出し、見込みは出したまま", async ({ page }) => {
  await serve(page, { rookieFail: true });
  await open(page);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish).toBeVisible({ timeout: 30000 });
  await expect(finish.getByText("新人の記録を読み込めませんでした")).toBeVisible();
  await expect(finish.locator(".oapc-row")).toHaveCount(6);
  await expect(finish.locator(".oapc-rk")).toHaveCount(0);
});
