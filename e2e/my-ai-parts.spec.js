import { test, expect } from "./fixtures.js";
import { mkdirSync } from "node:fs";

/**
 * /my の AI予想の部品5つ（今日: 外枠アラート・今日の新人、レース: 着順の見込み・1着2着の見込み・5号艇アラート）。
 * 中身は /today・AI予想タブと同じ部品で、ここでは「板に出る・見出しを重ねない・断りが部品ごとに付く・行が無い／アラートが無いときの一言・失敗を出す」を見る。
 * 表の行は日で変わるので outer_alert_*・races 等を差し替える。MY_AI_SHOTS=<dir> のとき 375/1440・ライト/ダークの撮りを書く（画面の PR の撮り）
 */
test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (venue, no) => `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
const RACE_ID = rid(3, 5);
const SHOTS = process.env.MY_AI_SHOTS;

// ---- 今日 ----
// [場, R, 締切, 5号艇の帯, 6号艇の帯]
const RACES = [
  [3, 5, "12:14", 1, 2], [5, 4, "12:41", 0, null], [6, 7, "13:08", null, 1], [7, 2, "13:30", 2, null], [8, 9, "14:02", null, 0],
];
const PRED = RACES.map(([v, n, , a5, a6]) => ({ race_id: rid(v, n), racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: a5, alert6_band: a6 }));
const RACE_ROWS = [...RACES.map(([v, n, t]) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null })), { race_id: rid(4, 4), venue_code: 4, race_number: 4, start_time: "12:55:00", cancellation_status: null }];
const ENTRIES = [
  ...RACES.flatMap(([v, n]) => [5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" }))),
  { race_id: rid(4, 4), boat_number: 4, racer_id: 5102, player_name: "新人5102", grade: "B2" },
  { race_id: rid(3, 5), boat_number: 3, racer_id: 5101, player_name: "新人5101", grade: "B2" },
];
const ROOKIES = [5101, 5102].map((id) => ({
  racer_id: id, first_run_date: "2025-10-03", runs_before: 188,
  monthly_top3: [{ m: "2026-11", n: 30, top3: 6 }, { m: "2026-12", n: 12, top3: 3 }],
  race_ids: id === 5101 ? [rid(3, 5)] : [rid(4, 4)],
}));
const ROOKIE_DAILY = [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }];

// ---- レース ----
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: i === 5 ? "A1" : "B1", age: 30, winRate: 5, localWinRate: 5, motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35 }));
const edgeData = {
  generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  races: [{ raceId: RACE_ID, venueCode: 3, venue: "江戸川", raceNumber: 5, startTime: "23:50", raceGrade: "一般", raceStage: "予選", cancellationStatus: null, entries, predictions: null, exhibitionData: [], result: null }],
};
const W = [0.4, 0.2, 0.15, 0.12, 0.08, 0.05];
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) => [1, 2, 3, 4, 5, 6].flatMap((j) => (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))));
const TRI = ORDER.map(([i]) => W[i - 1] / 20);
const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
const ROW = {
  race_id: RACE_ID, racer_ids: [4001, 4002, 4003, 5101, 4005, 4006], p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b), p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, 0.41, null, null], p_trifecta: TRI, alert5_band: 2, alert6_band: null, model_version: "outer_alert_v2",
};
const DAILY = Array.from({ length: 30 }, (_, i) => ({
  race_date: `2026-11-${String(i + 1).padStart(2, "0")}`,
  boats: { 5: { all_n: 100, all_top3: 36, alert_n: 8, alert_top3: 6 }, 6: { all_n: 100, all_top3: 30, alert_n: 8, alert_top3: 5 } },
  alerts: [],
}));

async function serve(page, { row = ROW, rowFail = false, predictionsFail = false } = {}) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/predictions/**", (route) => (predictionsFail ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: edgeData })));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    if (rowFail) return route.fulfill({ status: 500, json: { message: "boom" } });
    if ((route.request().headers().accept ?? "").includes("vnd.pgrst.object")) {
      return row ? route.fulfill({ json: row }) : route.fulfill({ status: 406, json: { code: "PGRST116" } });
    }
    // 今日のアラートの一覧は race_id の範囲で引く。AI予想の1行は eq
    return route.fulfill({ json: route.request().url().includes("race_id=eq.") ? (row ? [row] : []) : PRED });
  });
  await page.route("**/rest/v1/outer_alert_daily?*", (route) => route.fulfill({ json: [...DAILY, ...ROOKIE_DAILY] }));
  await page.route("**/rest/v1/rookie_daily?*", (route) => route.fulfill({ json: ROOKIES }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
}

const seed = (page, key, scene, cards) =>
  page.addInitScript(([k, s, c]) => localStorage.setItem(k, JSON.stringify({ version: 1, scene: s, items: c.map((card) => ({ card })) })), [key, scene, cards]);

async function shoot(page, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const [w, h] of [[375, 900], [1440, 1000]]) {
    for (const theme of ["light", "dark"]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await page.screenshot({ path: `${SHOTS}/${name}-${w}-${theme}.png`, fullPage: true });
    }
  }
}

test("足す板に AI予想の部品が出て（ja）、足すと板に載り、既定の並びには入らない。題は訳が入る", async ({ page }) => {
  await serve(page);
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.goto("/my");
  await expect(page.getByTestId("my-today-outer-alert")).toHaveCount(0); // 既定の並びに入れない
  await page.getByRole("button", { name: /パネル/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "AI予想" })).toBeVisible();
  await sheet.getByRole("button", { name: /外枠が絡みやすいレース/ }).click();
  await sheet.getByRole("button", { name: "決定" }).click(); // 足すも下書き→決定（2026-12-22）
  const part = page.locator("section.my-part", { hasText: "外枠が絡みやすいレース" });
  await expect(part.getByTestId("my-today-outer-alert")).toBeVisible({ timeout: 30000 });
  await expect(part.locator(".my-part__more")).toHaveAttribute("href", "/today#outer-alert");
});

test("今日のボード: 外枠アラートと今日の新人は部品の枠に出て、見出しを重ねず、断りが部品ごとに付く", async ({ page }) => {
  await serve(page);
  await seed(page, "boatai-user:layout:my", "my", ["my.aiOuterAlert", "my.aiRookie"]);
  await page.goto("/my");
  const alert = page.getByTestId("my-today-outer-alert");
  await expect(alert.getByTestId("outer-alert-today")).toBeVisible({ timeout: 30000 });
  await expect(alert.locator(".outer-alert__list").first().locator("li")).toHaveCount(5 + 1); // 同じ /today の一覧と同じ先頭6件
  await expect(alert.locator("h2")).toHaveCSS("font-size", "0px"); // 見出しの字は部品の枠が持つので隠す（「?」だけ残す）
  await expect(alert.locator("h2 button").first()).toBeVisible();
  await expect(alert).toContainText("舟券の買い目ではありません");
  await expect(alert.locator(".my-ai__disc")).toContainText("日本国内に住む20歳以上の方だけができます");
  const rookie = page.getByTestId("my-today-rookie");
  await expect(rookie.getByTestId("outer-rookie-today")).toBeVisible({ timeout: 30000 });
  await expect(rookie.locator(".outer-rookie__list").first().locator("li")).toHaveCount(2);
  await expect(rookie.locator(".my-ai__disc")).toContainText("今日の結果を保証するものではありません");
  await shoot(page, "today");
});

test("レースのボード: 着順の見込み・1着2着の見込み・5号艇アラートを出す", async ({ page }) => {
  await serve(page);
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
  await seed(page, "boatai-user:layout:myRace", "myRace", ["myRace.ai.alert", "myRace.ai.finish", "myRace.ai.firstSecond"]);
  await page.goto(`/my?race=${RACE_ID}`);
  const finish = page.getByTestId("my-race-ai-finish");
  await expect(finish.locator(".oapc-row")).toHaveCount(6, { timeout: 30000 });
  await expect(finish.locator("h3")).toHaveCSS("font-size", "0px");
  await expect(finish.locator("h3 button").first()).toBeVisible();
  await expect(finish.locator(".oapc-row").nth(0)).toContainText("テスト選手1");
  await expect(finish.locator(".oapc-row").nth(4)).toContainText("アラート");
  // 棒は塗られている（色の変数は親の .oapc が持つので、包み忘れると透明になる）
  await expect(finish.locator(".oapc-vb i").first()).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(finish.locator(".my-ai__disc")).toContainText("結果を保証するものではありません");
  const fs = page.getByTestId("my-race-ai-first-second");
  await expect(fs.locator("button.oapc-c")).toHaveCount(30);
  await expect(fs.locator(".my-ai__disc")).toContainText("日本国内に住む20歳以上の方だけができます");
  const alert = page.getByTestId("my-race-ai-alert");
  await expect(alert.getByTestId("oaba-5")).toContainText("1,801件中1,402件が3着以内");
  await expect(alert.getByTestId("oaba-6")).toHaveCount(0);
  await shoot(page, "race");
});

test("375px のレースのボードは横にはみ出さない（題が長くても）", async ({ page }) => {
  await serve(page);
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
  await seed(page, "boatai-user:layout:myRace", "myRace", ["myRace.ai.alert", "myRace.ai.finish", "myRace.ai.firstSecond"]);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/my?race=${RACE_ID}`);
  await expect(page.getByTestId("my-race-ai-first-second").locator("button.oapc-c").first()).toBeVisible({ timeout: 30000 });
  const w = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(w.scroll).toBeLessThanOrEqual(w.client);
  // 題は訳（キーのままにしない）
  await expect(page.locator("section.my-part h2").first()).not.toContainText("myBoard.");
});

test("アラートの無いレースは一言", async ({ page }) => {
  await serve(page, { row: { ...ROW, alert5_band: null } });
  await seed(page, "boatai-user:layout:myRace", "myRace", ["myRace.ai.alert"]);
  await page.goto(`/my?race=${RACE_ID}`);
  await expect(page.getByTestId("my-race-ai-alert")).toContainText("このレースに5号艇・6号艇のアラートはありません", { timeout: 30000 });
});

test("AI予想の行が無いレース（朝の生成の前）は一言", async ({ page }) => {
  await serve(page, { row: null });
  await seed(page, "boatai-user:layout:myRace", "myRace", ["myRace.ai.finish"]);
  await page.goto(`/my?race=${RACE_ID}`);
  await expect(page.getByTestId("my-race-ai-finish")).toContainText("AI予想は、まだ出ていません", { timeout: 30000 });
});

test("取得に失敗したら、データなしにせず失敗を出す", async ({ page }) => {
  await serve(page, { rowFail: true });
  await seed(page, "boatai-user:layout:myRace", "myRace", ["myRace.ai.finish"]);
  await page.goto(`/my?race=${RACE_ID}`);
  await expect(page.locator(".inline-fetch-error").first()).toBeVisible({ timeout: 30000 });
});
