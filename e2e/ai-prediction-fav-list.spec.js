import { test, expect } from "./fixtures.js";
import { picksOfDay } from "../src/pure/aiTabPicks.js";
import { TRIFECTA_ORDER } from "../src/pure/outerAlertTrifecta.js";

/**
 * /ai-prediction の「昨日の本命の着順（全レース）」（承認モック 12/18）。
 *   - 昨日のまとめの下に折りたたみがあり、開くと結果が確定したレースを締切の早い順に1行ずつ（当たりも外れも同じ高さ）
 *   - 本命＝1着の見込みが最も高い艇。行は選手名・見込み・着（✓ は1着だけ）、/race/<id> の結果へ。一覧は高さ制限つきの枠、末尾に「閉じる」
 *   - 結果の無いレースは並べない。本命が完走しなかったら「着なし」。取得に失敗してもまとめは消えない
 * 時計は JST 12:00（2026-12-10）に固定し、昨日は 12-09。DB は差し替える。
 */

test.describe.configure({ timeout: 120_000 });

const YESTERDAY = "2026-12-09";
const rid = (venue, no) => `${YESTERDAY}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
const pwin = (fav) => [1, 2, 3, 4, 5, 6].map((b) => (b === fav ? 0.5 : 0.1));
// [場, R, 締切, 本命, 着順（rank1〜）]
const RACES = [
  [2, 1, "10:40", 1, [1, 2, 3, 4, 5, 6]], // 本命が1着
  [3, 2, "11:20", 1, [4, 5, 6, 2, 3, 1]], // 本命が6着
  [4, 3, "12:00", 6, [1, 2, 3, 4, 5]], // 本命(6)が完走せず → 着なし
  [6, 5, "12:10", 2, [1, 2, 3, 4, 5, 6]], // 本命(2)が2着 → ✓ は付けない（✓ は1着だけ）
  [5, 4, "12:30", 2, null], // 結果なし → 並べない
  [7, 6, "13:00", 1, [1, 2, 3, 4, 5, 6], [3]], // 返還艇あり → 並べない（上のまとめと同じ条件）
];
const PRED = {
  p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1],
  p_top2: [0.5, 0.4, 0.3, 0.3, 0.3, 0.3],
  p_top3: [0.6, 0.5, 0.5, 0.4, 0.4, 0.4],
  p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120),
  model_version: "m1",
};
const picks = picksOfDay(Array.from({ length: 40 }, () => ({ finishOrder: [1, 2, 3, 4, 5, 6], prediction: PRED })));

async function serve(page, { failResults = false } = {}) {
  await page.clock.setFixedTime(new Date("2026-12-10T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: RACES.map(([v, n, , fav]) => ({ race_id: rid(v, n), p_win: pwin(fav), racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: null, alert6_band: null })) }),
  );
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: [{ race_date: YESTERDAY, boats: {}, alerts: [], picks }] }));
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: RACES.map(([v, n, t]) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null })) }),
  );
  await page.route("**/rest/v1/race_results?*", (route) => {
    // 本命の着順の取得（refund_boats を選ぶ問い合わせ）だけを失敗させる。アラートの一覧の取得は通す
    if (failResults && route.request().url().includes("refund_boats")) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({
      json: RACES.filter((r) => r[4]).map(([v, n, , , order, refund]) => ({ race_id: rid(v, n), refund_boats: refund ?? null, ...Object.fromEntries(order.map((b, i) => [`rank${i + 1}`, b])) })),
    });
  });
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: RACES.flatMap(([v, n]) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" }))) }),
  );
}

test("昨日の本命の着順: 結果の確定したレースだけを締切の早い順に1行ずつ、着なしと✓、結果への行", async ({ page }) => {
  await serve(page);
  await page.goto("/ai-prediction");
  const fav = page.getByTestId("ai-pred-fav");
  await expect(fav).toBeVisible({ timeout: 30000 });
  await expect(fav.locator("summary")).toHaveText("本命の着順を全4レース見る"); // 結果の無い5場4Rは数えない
  // 開閉の印はページ下の節と同じ意味（閉じ ▼・開き ▲）
  const mark = () => fav.locator("summary").evaluate((el) => getComputedStyle(el, "::before").content);
  expect(await mark()).toBe('"▼"');
  await fav.locator("summary").click();
  expect(await mark()).toBe('"▲"');
  const rows = fav.getByTestId("ai-pred-fav-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("10:40");
  await expect(rows.nth(0)).toContainText("✓ 1着");
  await expect(rows.nth(0)).toContainText("選手2-1"); // 本命の艇の選手
  await expect(rows.nth(0)).toContainText("1着の見込み 50%");
  await expect(rows.nth(1)).toContainText("6着");
  await expect(rows.nth(1)).not.toContainText("✓");
  await expect(rows.nth(2)).toContainText("着なし");
  await expect(rows.nth(3)).toContainText("2着");
  await expect(rows.nth(3)).not.toContainText("✓"); // ✓ は1着だけ（上のまとめの基準と同じ）
  await expect(rows.nth(0)).toHaveAttribute("href", `/race/${rid(2, 1)}?tab=result`);
  await expect(fav.getByTestId("ai-pred-fav-tally")).toContainText("1着 1レース・2着 1レース・3着 0レース・4着以下・着なし 2レース（3着以内は合わせて 2レース）");
  // 当たりも外れも同じ高さ
  const h = async (i) => (await rows.nth(i).boundingBox()).height;
  expect(await h(1)).toBeCloseTo(await h(0), 0);
  await expect(fav).toContainText("✓ は本命が1着だったレースです");
  await expect(fav).toContainText("この見込みは結果を保証するものではありません");
  // 末尾の「閉じる」で閉じられる
  await fav.getByRole("button", { name: "閉じる" }).click();
  await expect(fav).not.toHaveAttribute("open", "");
});

test("昨日の本命の着順: 取得に失敗しても、まとめは消えず、失敗を出す", async ({ page }) => {
  await serve(page, { failResults: true });
  await page.goto("/ai-prediction");
  const sum = page.getByTestId("ai-pred-yesterday-picks");
  await expect(sum).toContainText("40レース中40回", { timeout: 30000 });
  await expect(sum).toContainText("昨日の本命の着順を読み込めませんでした");
});

for (const width of [375, 1440]) {
  test(`${width}px: 着順の一覧は横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    await page.goto("/ai-prediction");
    const fav = page.getByTestId("ai-pred-fav");
    await fav.locator("summary").click({ timeout: 30000 });
    await expect(fav.getByTestId("ai-pred-fav-row").first()).toBeVisible();
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(m.sw, "横にはみ出さない").toBeLessThanOrEqual(m.cw + 1);
  });
}
