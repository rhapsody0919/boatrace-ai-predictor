import { test, expect } from "./fixtures.js";

/**
 * /today の「外枠が絡みやすいレース」の今日のカード（outer-boats-alert spec FR-1、承認モック4版）。
 *   - 公開した（OUTER_ALERT_PUBLIC）ので、印（?outer=1）が無くても節を出す
 *   - 件数と締切前の艇ごとの件数、締切の近い順の5件、残りは畳む。締切を過ぎた分は「今日の確定分」に着と「n件中m件」
 *   - 中止・欠場のレースは外す。右の割合は帯の実績（src/pure/outerAlertBands.js、C1 の v2）
 *   - アラートが0件の日は1文、取得の失敗は「データなし」にせず失敗を出す
 *   - 断りの2つ（結果を保証しない・投票は日本国内に住む20歳以上）。2枚で1つだけ出す（外枠・新人の下に同じ文を並べない）
 * 表はまだ空なので、DB に依存しないよう outer_alert_predictions と races 等を差し替える。録画の試験は表に行ができてから（plan §7）。
 * 時計は JST 12:00 に固定する（締切の前と後を分けるため）。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (venue, no) => `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
// [場, R, 締切, 5号艇の帯, 6号艇の帯, 中止]
const RACES = [
  [2, 1, "10:40", 2, null, false], // 締切の後・確定（5号艇 2着）
  [4, 1, "11:30", null, 0, false], // 締切の後・未確定
  [3, 5, "12:14", 1, 2, false], // 同じレースで両方
  [5, 4, "12:41", 0, null, false],
  [6, 7, "13:08", null, 1, false],
  [7, 2, "13:30", 2, null, false],
  [8, 9, "14:02", null, 0, false],
  [9, 3, "14:30", 1, null, true], // 中止
  [10, 6, "15:00", 0, null, false], // 欠場の艇がいる
];
const PRED = RACES.map(([v, n, , a5, a6]) => ({
  race_id: rid(v, n),
  racer_ids: [1, 2, 3, 4, 5005, 5006],
  alert5_band: a5,
  alert6_band: a6,
}));
const RACE_ROWS = RACES.map(([v, n, t, , , cancelled]) => ({
  race_id: rid(v, n),
  venue_code: v,
  race_number: n,
  start_time: `${t}:00`,
  cancellation_status: cancelled ? "confirmed" : null,
}));
const RESULTS = [{ race_id: rid(2, 1), rank1: 1, rank2: 5, rank3: 3, rank4: 2, rank5: 4, rank6: 6 }];
const TIMINGS = [{ race_id: rid(10, 6), boat_number: 3, finish_mark: "欠" }];
const ENTRIES = RACES.flatMap(([v, n]) =>
  [5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" })),
);

async function serve(page, { predictions = PRED, failPredictions = false } = {}) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    failPredictions ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fulfill({ json: predictions }),
  );
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_results?*", (route) => route.fulfill({ json: RESULTS }));
  await page.route("**/rest/v1/race_start_timings?*", (route) => route.fulfill({ json: TIMINGS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
}

test("公開後は印が無くても節を出す", async ({ page }) => {
  await serve(page);
  await page.goto("/today");
  await expect(page.getByTestId("outer-alert-today")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
});

test("?outer=1 で今日のアラート: 件数・締切の近い順・畳み・確定分・断り", async ({ page }) => {
  await serve(page);
  await page.goto("/today?outer=1");
  const card = page.getByTestId("outer-alert-today");
  await expect(card).toBeVisible({ timeout: 30000 });
  // 中止（9場）と欠場（10場）を外して8件。締切前は 12:14 以降の6件（5号艇3・6号艇3）
  await expect(card.locator(".outer-alert__count")).toContainText("アラート 8件");
  await expect(card.locator(".outer-alert__count")).toContainText("うち締切前 6件（5号艇 3・6号艇 3）");
  const first = card.locator(".outer-alert__list").first().locator("li");
  await expect(first).toHaveCount(6); // 同じ /today のイン崩れの一覧と同じ先頭6件
  await expect(first.nth(0)).toContainText("12:14");
  await expect(first.nth(0).getByRole("img", { name: "5号艇" })).toBeVisible();
  // 5号艇の帯1の実績 1,844件中1,317件 → 1317/1844=71%
  await expect(first.nth(0)).toContainText("71%");
  // 1レース1行（オーナー 12/16 案C）。「同じくらいの見込み」の説明は見出しの「?」へ移し、行には件数だけ残す
  await expect(first.nth(0)).toContainText("過去のアラートの3着以内（見込みが同程度） 1,844件中1,317件");
  await expect(first.nth(0)).toContainText("選手3-5 A1");
  await expect(first.nth(1).getByRole("img", { name: "6号艇" })).toBeVisible();
  await expect(first.nth(4)).toContainText("13:30");
  await expect(card.getByText(/締切前の残り/)).toHaveCount(0);
  // 締切の後: 2件のうち確定は1件（5号艇 2着）
  const done = card.locator(".outer-alert__fold--done");
  await expect(done).toContainText("締切を過ぎた2件のうち、確定 1件中1件が3着内");
  await done.locator("summary").click();
  await expect(done.locator("li").nth(0)).toContainText("2着");
  await expect(done.locator("li").nth(1)).toContainText("未確定");
  // 締切の後の行は結果のタブへ（確定前は AI予想タブ）
  await expect(done.locator("li").nth(0).locator("a")).toHaveAttribute("href", `/race/${rid(2, 1)}?tab=result`);
  await expect(card).not.toContainText("15:00");
  await expect(card).not.toContainText("14:30");
  await expect(first.nth(0).locator("a")).toHaveAttribute("href", `/race/${rid(3, 5)}?tab=aiPrediction`);
  await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
  await expect(card).toContainText("買い目ではありません");
});

test("見出しの「?」に仕組みの説明があり、行には出さない（オーナー 12/16 案C）", async ({ page }) => {
  await serve(page);
  await page.goto("/today?outer=1");
  const card = page.getByTestId("outer-alert-today");
  await expect(card.locator(".outer-alert__list").first()).toBeVisible({ timeout: 30000 });
  await expect(card.locator(".outer-alert__lead")).toHaveCount(0);
  await card.getByRole("button", { name: /説明/ }).first().click();
  await expect(page.getByRole("note")).toContainText("朝の出走表と前日までの走から計算");
  await expect(page.getByRole("note")).toContainText("今のアラート: 5070以上");
});

test("アラートが0件の日は1文", async ({ page }) => {
  await serve(page, { predictions: [] });
  await page.goto("/today?outer=1");
  const card = page.getByTestId("outer-alert-today");
  await expect(card).toContainText("今日はアラートのレースがありません", { timeout: 30000 });
  await expect(card.locator(".outer-alert__list")).toHaveCount(0);
  // 割合の無い日は「右の割合は」の注を出さない。断りは残す
  await expect(card).not.toContainText("3着内の割合は");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
});

test("取得の失敗は「データなし」にせず失敗を出す", async ({ page }) => {
  await serve(page, { failPredictions: true });
  await page.goto("/today?outer=1");
  await expect(page.getByText("外枠が絡みやすいレースを読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-alert-today")).toHaveCount(0);
});

test("トップは締切の近い3件と「今日のデータ」への入口だけ（オーナー 12/10「質問3は b」）", async ({ page }) => {
  await serve(page);
  await page.goto("/?outer=1");
  const card = page.getByTestId("outer-alert-today");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card.locator(".outer-alert__count")).toContainText("アラート 8件");
  await expect(card.locator(".outer-alert__list li")).toHaveCount(3);
  await expect(card.locator(".outer-alert__list li").nth(0)).toContainText("12:14");
  await expect(card.getByRole("link", { name: /今日のデータ/ })).toHaveAttribute("href", "/today#outer-alert");
  // 畳み・今日の確定分・割合の注は /today だけ。断りはトップにも出す
  await expect(card.locator("details")).toHaveCount(0);
  await expect(card).not.toContainText("3着内の割合は");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
  await expect(page.getByTestId("outer-alert-disc")).toContainText("日本国内に住む20歳以上の方だけができます");
});

test("断りは外枠・新人の2枚で1つだけ出す", async ({ page }) => {
  await serve(page);
  await page.goto("/today");
  await expect(page.getByTestId("outer-alert-today")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-rookie-today")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-alert-disc")).toHaveCount(1);
  await expect(page.getByText("今日の結果を保証するものではありません")).toHaveCount(1);
  await expect(page.getByText("日本国内に住む20歳以上の方だけができます")).toHaveCount(1);
});

// 当たりの札「✓ N着」は結果が出た後にしか出ず、録画の色の検査（smoke/contrast）に写らない
for (const theme of ["light", "dark"]) {
  test(`当たりの札の字は地と 4.5:1 以上（${theme}）`, async ({ page }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await page.goto("/today?outer=1");
    const done = page.getByTestId("outer-alert-today").locator(".outer-alert__fold--done");
    await done.locator("summary").click({ timeout: 30000 });
    await expect(done.locator(".outer-alert__rank--hit")).toContainText("2着");
    const { violations } = await new AxeBuilder({ page }).include(".outer-alert__rank--hit").withRules(["color-contrast"]).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => n.any[0]?.message))).toEqual([]);
  });
}
