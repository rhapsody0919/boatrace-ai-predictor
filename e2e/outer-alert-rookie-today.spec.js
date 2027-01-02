import { test, expect } from "./fixtures.js";

/**
 * /today とトップの「今日走る新人」（outer-boats-alert spec FR-2、承認モック4版の2）。
 *   - 公開（OUTER_ALERT_PUBLIC、オーナー 2026-12-12）の後は印が無くても出す
 *   - 次の締切の近い順（締切を過ぎた・中止のレースは次に数えない、走り終えた新人は出さない）。3人と「残り n人」の畳み
 *   - 行は締切・場 R・艇・名前・級、記録上のデビューからの期間と走数、月ごとの図と今月途中の「N走中n回（%）」
 *   - 取得の失敗は失敗を出し、アラートの節は残す。断りの2つ
 * 表の行は日で変わるので、REST を差し替える。時計は JST 12:00 に固定。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (venue, no) => `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
// [登番, 場, R, 締切, 艇, 中止]
const RUNS = [
  [5101, 3, 4, "12:14", 3, false],
  [5102, 4, 4, "12:55", 4, false],
  [5103, 5, 8, "13:58", 6, false],
  [5104, 6, 2, "14:20", 2, false],
  [5105, 7, 1, "11:30", 5, false], // 締切の後だけ → 出さない
  [5106, 8, 9, "12:40", 1, true], // 中止 → 次の 15:10 を出す
  [5106, 8, 12, "15:10", 1, false],
];
const ROOKIES = [5101, 5102, 5103, 5104, 5105, 5106].map((id) => ({
  racer_id: id,
  first_run_date: "2025-10-03",
  runs_before: id === 5103 ? 0 : 188,
  monthly_top3: [
    { m: "2026-11", n: 30, top3: 6 },
    { m: "2026-12", n: 12, top3: 3 },
  ],
  race_ids: RUNS.filter((r) => r[0] === id).map((r) => rid(r[1], r[2])),
}));
const RACE_ROWS = RUNS.map(([, v, n, t, , cancelled]) => ({
  race_id: rid(v, n),
  venue_code: v,
  race_number: n,
  start_time: `${t}:00`,
  cancellation_status: cancelled ? "confirmed" : null,
}));
const ENTRIES = RUNS.map(([id, v, n, , boat]) => ({ race_id: rid(v, n), boat_number: boat, racer_id: id, player_name: `新人${id}`, grade: "B2" }));
const DAILY = [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }];

async function serve(page, { failRookies = false, results = [] } = {}) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/rookie_daily?*", (route) =>
    failRookies ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fulfill({ json: ROOKIES }),
  );
  await page.route("**/rest/v1/outer_alert_daily?*", (route) => route.fulfill({ json: DAILY }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
  await page.route("**/rest/v1/race_results?*", (route) => route.fulfill({ json: results }));
}

test("公開後は印が無くても出す", async ({ page }) => {
  await serve(page);
  await page.goto("/today");
  const card = page.getByTestId("outer-rookie-today");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
});

test("?outer=1 で締切の近い順の3人と残りの畳み・図・断り", async ({ page }) => {
  await serve(page);
  await page.goto("/today?outer=1");
  const card = page.getByTestId("outer-rookie-today");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card).toContainText("今日 6人、うち締切前 5人");
  const rows = card.locator(".outer-rookie__list").first().locator("li");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("締切 12:14");
  await expect(rows.nth(0)).toContainText("新人5101 B2");
  await expect(rows.nth(0)).toContainText("記録上のデビューから1年2か月・188走");
  await expect(rows.nth(0)).toContainText("3着以内 今月途中 12走中3回（25%）");
  await expect(rows.nth(0).locator("svg path")).toHaveCount(2); // 本人の線と新人全体の点線
  await expect(rows.nth(0).locator("a")).toHaveAttribute("href", `/race/${rid(3, 4)}?tab=aiPrediction`);
  await expect(rows.nth(2)).toContainText("13:58");
  await expect(rows.nth(2)).toContainText("今日が記録上の初めての走"); // 前日までの走が0
  const fold = card.locator("details");
  await expect(fold.locator("summary")).toHaveText("残り 3件");
  await fold.locator("summary").click();
  await expect(fold.locator("li").nth(1)).toContainText("締切 15:10");
  // 締切を過ぎた新人は消さず、締切前の行の下に着つきで残す（オーナー 2026-12-15）。着の行が無い走は「未確定」
  const last = fold.locator("li").nth(2);
  await expect(last).toContainText("新人5105");
  await expect(last).toContainText("締切 11:30");
  await expect(last.getByTestId("outer-rookie-result")).toHaveText("未確定");
  await expect(last.getByTestId("outer-rookie-closed-head")).toBeVisible(); // 締切後の頭に区切り
  await expect(last.locator("a")).toHaveAttribute("href", `/race/${rid(7, 1)}?tab=result`); // 終わった走は結果のタブへ
  // 注記が「?」に畳まれていれば（TermHintButton）押して開き、その吹き出しの中で文を見る。畳まれていなければ今までどおりカードの中
  const hint = card.getByRole("button", { name: "用語の説明を見る" });
  const hasHint = (await hint.count()) > 0;
  if (hasHint) await hint.first().click();
  await expect(hasHint ? page.locator(".term-hint__popover") : card).toContainText("図の縦は0〜60%で固定");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
});

test("見出しは締切前・締切後・中止の人数を分けて出す（足すと今日の人数）", async ({ page }) => {
  await serve(page);
  const races = RACE_ROWS.map((r) => (r.race_id === rid(3, 4) ? { ...r, cancellation_status: "confirmed" } : r));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: races }));
  await page.goto("/today");
  await expect(page.getByTestId("outer-rookie-today")).toContainText("（今日 6人、うち締切前 4人・締切後 1人・中止 1人）", { timeout: 30000 });
});

test("375px: 見出しの区分と着の札は途中で折れず、「?」に人数の数え方がある", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await serve(page);
  const races = RACE_ROWS.map((r) => (r.race_id === rid(3, 4) ? { ...r, cancellation_status: "confirmed" } : r));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: races }));
  await page.route("**/rest/v1/rookie_daily?*", (route) => route.fulfill({ json: [...ROOKIES, { ...ROOKIES[0], racer_id: 5199, race_ids: [] }] }));
  await page.goto("/today");
  const card = page.getByTestId("outer-rookie-today");
  const groups = card.locator(".outer-alert__lead .outer-rookie__nw");
  await expect(groups).toHaveText(["（今日 7人、", "うち締切前 4人・", "締切後 1人・", "中止 1人・", "ほか 1人）"], { timeout: 30000 });
  expect(await groups.evaluateAll((els) => els.map((e) => e.getClientRects().length))).toEqual([1, 1, 1, 1, 1]);
  await card.locator("details summary").click();
  const badge = card.getByTestId("outer-rookie-result");
  await expect(badge).toHaveCSS("white-space", "nowrap");
  await card.getByRole("button", { name: "用語の説明を見る" }).first().click();
  await expect(page.locator(".term-hint__popover")).toContainText("締切前の走が残る人は締切前に入れます。「ほか」はレースの情報を読めなかった人です。");
});

test("確定した走は着順を出す（締切前の下に、新しい締切から）", async ({ page }) => {
  await serve(page, { results: [{ race_id: rid(7, 1), rank1: 2, rank2: 5, rank3: 1, rank4: 3, rank5: 4, rank6: 6 }] });
  await page.goto("/today");
  const card = page.getByTestId("outer-rookie-today");
  await expect(card).toBeVisible({ timeout: 30000 });
  await card.locator("details summary").click();
  await expect(card.getByTestId("outer-rookie-result")).toHaveText("2着"); // 5105 は5号艇で2着
});

test("トップは3人と「今日のデータ」への入口", async ({ page }) => {
  await serve(page);
  await page.goto("/?outer=1");
  const card = page.getByTestId("outer-rookie-today");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card.locator("li")).toHaveCount(3);
  await expect(card.locator("details")).toHaveCount(0);
  await expect(card.getByRole("link", { name: /今日のデータ/ })).toHaveAttribute("href", "/today#outer-rookie");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
});

test("取得の失敗は失敗を出し、アラートの節は残す", async ({ page }) => {
  await serve(page, { failRookies: true });
  await page.goto("/today?outer=1");
  await expect(page.getByText("今日走る新人を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-rookie-today")).toHaveCount(0);
  await expect(page.getByTestId("outer-alert-today")).toBeVisible();
});
