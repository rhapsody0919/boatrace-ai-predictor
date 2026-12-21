import { test, expect } from "./fixtures.js";

/**
 * レース詳細の AI予想タブの頭の「このレースのアラート」（OuterAlertBadgeCard、オーナー承認 2026-12-17）。
 *   - 5号艇がアラートのレースだけ札を出す（6号艇の行は出さない）。値は帯の実績（5号艇の帯2 = 1,801件中1,402件 78%）で、モデルの%でない
 *   - 全国の全レースの5号艇 38%、直近30日は outer_alert_daily の30日分の合計（8件×30日 = 240件中180件 75%）
 *   - 表の5号艇に「アラート」の札。アラートで無いレースは札も注も出さない
 *   - 直近30日の取得が失敗しても札は出し、失敗を出す（「データなし」にしない）
 * DB に依存しないよう outer_alert_predictions・outer_alert_daily と予想の API を差し替える。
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

// 1着の見込み w。2着・3着は残りの艇で等しく分ける（和は1）。4号艇は新人
const W = [0.4, 0.2, 0.15, 0.12, 0.08, 0.05];
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) =>
  [1, 2, 3, 4, 5, 6].flatMap((j) => (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))),
);
const TRI = ORDER.map(([i]) => W[i - 1] / 20);
const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
const ROW = {
  race_id: RACE_ID,
  racer_ids: [4001, 4002, 4003, 5101, 4005, 4006],
  p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b),
  p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, 0.41, null, null],
  p_trifecta: TRI,
  alert5_band: 2,
  alert6_band: null,
  model_version: "outer_alert_v2",
};

async function serve(page, { row = ROW, fail = false } = {}) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    if (single) return row ? route.fulfill({ json: row }) : route.fulfill({ status: 406, json: { code: "PGRST116" } });
    return route.fulfill({ json: row ? [row] : [] });
  });
}


const DAILY = Array.from({ length: 30 }, (_, i) => ({
  race_date: `2026-11-${String(i + 1).padStart(2, "0")}`,
  boats: {
    5: { all_n: 100, all_top3: 36, alert_n: 8, alert_top3: 6 },
    6: { all_n: 100, all_top3: 30, alert_n: 8, alert_top3: 5 },
  },
  alerts: [],
}));

async function serveAlert(page, { row = ROW, dailyFail = false } = {}) {
  await serve(page, { row });
  await page.route("**/rest/v1/outer_alert_daily*", (route) =>
    dailyFail ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fulfill({ json: DAILY }),
  );
}

const open = (page) => page.goto(`/race/${RACE_ID}?tab=aiPrediction`);

test("5号艇アラートのレースは頭に札と帯の実績・直近30日を出す", async ({ page }) => {
  await serveAlert(page);
  await open(page);
  const card = page.getByTestId("oaba");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card).toContainText("このレースのアラート");
  await expect(page.getByTestId("oaba-5")).toContainText("5号艇アラート");
  await expect(page.getByTestId("oaba-5")).toContainText("78%");
  await expect(page.getByTestId("oaba-5")).toContainText("1,801件中1,402件が3着以内");
  await expect(page.getByTestId("oaba-5")).toContainText("全国の全レースの5号艇");
  await expect(page.getByTestId("oaba-5")).toContainText("38%");
  // 公開前の検証と本番で新人の除き方が違うので、「同じ条件」と言わず検証の中の話だと分かる字にする（窓口 2026-12-21）
  await expect(page.getByTestId("oaba-5")).toContainText("2024年1月〜2025年12月2日の検証。全国の率も、この検証の中で同じ除き方");
  await expect(page.getByTestId("oaba-5")).not.toContainText("同じ期間・同じ条件");
  await expect(page.getByTestId("oaba-5")).toContainText("テスト選手5（B1）");
  await expect(page.getByTestId("oaba-6")).toHaveCount(0);
  await expect(page.getByTestId("oaba-recent")).toContainText("5号艇 240件中180件（75%）");
  await expect(card).toContainText("複勝（2着まで）とは別の数字です");
  // 札はタブの最初の見出し（着順の見込み）より上
  const y = async (loc) => (await loc.boundingBox()).y;
  expect(await y(card)).toBeLessThan(await y(page.getByTestId("oapc-finish")));
  // 表の5号艇に札と、割合の違いの注
  await expect(page.getByTestId("oapc-finish").locator(".oapc-row").nth(4)).toContainText("アラート");
  await expect(page.getByTestId("oapc-finish")).toContainText("アラートの割合は、同じくらいの見込みだった過去の実績です");
});

test("アラートで無いレースは札も表の印も出さない", async ({ page }) => {
  await serveAlert(page, { row: { ...ROW, alert5_band: null } });
  await open(page);
  await expect(page.getByTestId("oapc-finish")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("oaba")).toHaveCount(0);
  await expect(page.locator(".oapc-alert-tag")).toHaveCount(0);
});

test("直近30日を読めなくても札は出し、失敗を出す", async ({ page }) => {
  await serveAlert(page, { dailyFail: true });
  await open(page);
  await expect(page.getByTestId("oaba-5")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("oaba-recent")).toHaveCount(0);
  await expect(page.getByText("直近30日のアラートの実績を読み込めませんでした")).toBeVisible();
});

// ---- レースを見る所の札（見出し・出走表・タブ名の点。オーナー承認 2026-12-20）----

test("アラートのレースは見出しの札・出走表の印・タブ名の点を出し、札を押すとAI予想タブが開く", async ({ page }) => {
  await serveAlert(page);
  await page.goto(`/race/${RACE_ID}`);
  const jump = page.getByTestId("race-detail-alert-jump");
  await expect(jump).toBeVisible({ timeout: 30000 });
  await expect(jump).toContainText("5号艇アラート");
  await expect(jump).not.toContainText("6号艇アラート");
  await expect(page.getByTestId("race-tab-alert-dot-aiPrediction")).toBeVisible();
  await expect(page.getByTestId("drt-alert-5")).toContainText("アラート");
  await expect(page.getByTestId("drt-alert-4")).toHaveCount(0);
  await jump.click();
  await expect(page.locator('[data-tab-id="aiPrediction"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("oaba")).toBeVisible();
  // 押したら画面もタブの帯まで動く（帯が画面の下にあっても。動かないと「押しても何も起きない」に見える）
  await expect
    .poll(async () => {
      const box = await page.locator('[data-tab-id="aiPrediction"]').boundingBox();
      return box && box.y >= 0 && box.y < 200;
    })
    .toBe(true);
});

test("6号艇もアラートなら札は1枚「5・6号艇アラート」", async ({ page }) => {
  await serveAlert(page, { row: { ...ROW, alert6_band: 1 } });
  await page.goto(`/race/${RACE_ID}`);
  await expect(page.getByTestId("outer-alert-badge-5-6")).toContainText("5・6号艇アラート", { timeout: 30000 });
  await expect(page.getByTestId("outer-alert-badge-5")).toHaveCount(0);
});

test("アラートで無いレースは見出しの札・出走表の印・タブ名の点を出さない", async ({ page }) => {
  await serveAlert(page, { row: { ...ROW, alert5_band: null } });
  await page.goto(`/race/${RACE_ID}`);
  await expect(page.locator('[data-tab-id="aiPrediction"]')).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("race-detail-alert-jump")).toHaveCount(0);
  await expect(page.getByTestId("race-tab-alert-dot-aiPrediction")).toHaveCount(0);
  await expect(page.locator('[data-testid^="drt-alert-"]')).toHaveCount(0);
});

// 1日分の取得は localStorage に JSON で残る。復元した値（Map は壊れる）でも画面が落ちず、札が出る（#5310 の CI で全画面が白くなった）
test("リロードしても（キャッシュから復元しても）画面は落ちず札が出る", async ({ page }) => {
  await serveAlert(page);
  await page.goto(`/race/${RACE_ID}`);
  await expect(page.getByTestId("race-detail-alert-jump")).toBeVisible({ timeout: 30000 });
  await page.reload();
  await expect(page.getByTestId("race-detail-alert-jump")).toBeVisible({ timeout: 30000 });
  await expect(page.locator('[data-tab-id="aiPrediction"]')).toBeVisible();
});
