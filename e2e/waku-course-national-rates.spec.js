// 枠別情報のコース別成績の「全選手」の行を、本人の「全期間」の行と同じ当社データの窓にし、1着率・2連対率・3連対率を出す
// （get_course_rate_baseline、マイグレーション 233。docs/design/waku-national-window/db-draft.md §8-1・§11）。
// 想定コースの表は本人の「全期間」の行の直下、全コース表は表の足（tfoot。3指標とも）。取得の失敗は行の中に出す。
// RPC は 233 の適用前は本番に無いので、返り値は 233 の形で差し替える（形は verify-rpc-output-keys が本番と照らす）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

// コースごとに違う値にして、想定コースの値を取り違えないことを見る
const NATIONAL = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((c) => [
    String(c),
    { entries: 120000 + c, wins: 0, top2: 0, top3: 0, winRate: 50 + c + 0.04, top2Rate: 60 + c + 0.04, top3Rate: 70 + c + 0.04 },
  ]),
);

async function openWakuTab(page, { failed }) {
  await page.route("**/rest/v1/rpc/get_course_rate_baseline*", (route) =>
    route.fulfill(
      failed
        ? { status: 500, json: { message: "test failure" } }
        : { json: { from: "2025-12-02", to: "2026-08-10", national: NATIONAL } },
    ),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  // race-detail-course-1（smoke）と同じ入り方（録画あり）
  await page.goto("/races/2026-08-11");
  await page.locator(".venue-grid-card--open").first().click();
  await page.locator(".race-card .predict-btn").first().click();
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  await expect(page.locator(".rwit-today-table")).toBeVisible({ timeout: 30000 });
}

test("想定コースの表と全コース表に、全選手（全期間）の1着率・2連対率・3連対率の行が出る", async ({ page }) => {
  await openWakuTab(page, { failed: false });
  const today = page.locator(".rwit-today-table tr.rwit-today-national");
  await expect(today).toHaveCount(1, { timeout: 30000 });
  // 本人の「全期間」の行の直下（同じ窓の行どうしを並べる）。見出しの名前だけを照らす（下に集計した期間の初日を添える、period-units）
  const above = await today.evaluate(
    (tr) => tr.previousElementSibling?.querySelector("th .rwit-today-label-name")?.innerText.trim(),
  );
  expect(above).toBe("全期間");
  // 札の中の文のすぐ後ろに「?」（札が3行に折れないように。visual-designer 12/12）
  await expect(today.locator(".rwit-today-national-label")).toHaveText(/^全選手の1コース（全期間）\?$/);
  await expect(today.locator("td")).toHaveText(["51.0", "61.0", "71.0", "12万"]);

  // 「?」の頭に数えた日の最初と最後
  await today.locator(".term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover.locator(".term-hint__period")).toContainText(
    "2025/12/2〜2026/8/10（当社データ、このレースの日を含まない）",
  );
  await expect(popover).toContainText("会場・級では絞りません");
  await page.keyboard.press("Escape");

  await page.locator(".rwit-fold-summary").click();
  const grid = page.locator(".rwit-grid tfoot tr, .rwit-grid tr.rwit-grid-national-row");
  await expect(grid).toHaveCount(1);
  await expect(grid.locator("th")).toHaveText("全選手（全期間）");
  await expect(grid.locator("td .rwit-grid-value")).toHaveText(["51.0", "52.0", "53.0", "54.0", "55.0", "56.0"]);
  // 2連対率・3連対率のタブでも全選手の値を出す
  await page.locator(".rwit-chip", { hasText: "2連対率" }).click();
  await expect(grid.locator("td .rwit-grid-value")).toHaveText(["61.0", "62.0", "63.0", "64.0", "65.0", "66.0"]);
  await page.locator(".rwit-chip", { hasText: "3連対率" }).click();
  await expect(grid.locator("td .rwit-grid-value").first()).toHaveText("71.0");
  // 375px で全コース表の6列が横にあふれない（母数つきの全選手の行で広げない）。旧の spec と同じく1着率のタブで測る
  // （2連対率・3連対率のタブは本人の行の「⚠100.0」で、全選手の行が無くても横スクロールになる）
  await page.locator(".rwit-chip", { hasText: "1着率" }).click();
  await expect(grid.locator("td .rwit-grid-value").first()).toHaveText("51.0");
  const fits = await page.locator(".rwit-grid-wrapper").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
});

test("全選手の値の取得に失敗したら、行の中に失敗を出す（空や0にしない）", async ({ page }) => {
  await openWakuTab(page, { failed: true });
  const today = page.locator(".rwit-today-table tr.rwit-today-national");
  await expect(today).toHaveCount(1, { timeout: 30000 });
  await expect(today.locator("td")).toHaveText("— 全選手の値を取得できませんでした");
  await page.locator(".rwit-fold-summary").click();
  await expect(page.locator(".rwit-grid tr.rwit-grid-national-row td")).toHaveText(
    "— 全選手の値を取得できませんでした",
  );
});
