// /today の「今日の AI予想」は全レースを DOM に作り、4件目からと絞り外を hidden で畳む（docs/design/raw-html-body/design.md §12.1、段1）。
// 守ること: /today は全件が DOM にあり見えるのは3件、畳みを開くと増え、どの幅でも横にはみ出さない。トップは今のまま（3件だけ作る）
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
// 12 レース（場1〜4・R1〜3）。締切は 12:10 から 10分おき＝全て締切前
const RACES = Array.from({ length: 12 }, (_, i) => ({ v: 1 + (i % 4), n: 1 + Math.floor(i / 4) }));
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const RACE_ROWS = RACES.map(({ v, n }, i) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${hhmm(730 + i * 10)}:00`, cancellation_status: null }));
const PRED = RACES.map(({ v, n }) => ({ race_id: rid(v, n), p_win: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08], racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: null, alert6_band: null }));

async function open(page, path) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: PRED }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.goto(path);
  const card = page.getByTestId("ai-picks");
  await expect(card.getByTestId("ai-picks-row").first()).toBeAttached({ timeout: 30000 });
  return card;
}

test("/today: 全12レースが DOM にあり、見えるのは3件。残りを開くと12件が見える。横にはみ出さない", async ({ page }) => {
  const card = await open(page, "/today");
  await expect(card.getByTestId("ai-picks-row")).toHaveCount(12);
  const visible = card.locator('[data-testid="ai-picks-row"]:visible');
  await expect(visible).toHaveCount(3);
  // hidden の件数＝全件−見える件数。hidden の行のリンクはキーボードの順に入らない（display:none）
  await expect(card.locator('li[hidden] [data-testid="ai-picks-row"]')).toHaveCount(9);
  const focusable = await card.locator('li[hidden] a').evaluateAll((as) => as.filter((a) => a.getClientRects().length > 0).length);
  expect(focusable).toBe(0);
  // hidden の行も同じ内部リンク（言語の接頭辞つき）と translate="no" を持つ
  await expect(card.locator('li[hidden] a').first()).toHaveAttribute("href", /\/race\/.+\?tab=aiPrediction/);
  await expect(card.locator('li[hidden] [translate="no"]')).toHaveCount(9);
  // 畳んだ行は1行の文だけ（チップ無し）。開くとチップに置き換わり、文は残らない（読み上げの二重を避ける）
  await expect(card.locator("li[hidden] .ai-picks__cell")).toHaveCount(0);
  await expect(card.locator("li[hidden]").first()).toHaveText(/^\d\d:\d\d \S+ \dR 1着の見込みが最も高いのは1号艇（30%）$/);
  expect(await card.locator("li:not([hidden]) .ai-picks__cell").count()).toBe(18);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await card.getByRole("button", { name: /残り 9R を見る/ }).click();
  await expect(visible).toHaveCount(12);
  await expect(card.locator("li .ai-picks__cell")).toHaveCount(72);
  await expect(card.locator("li:not([hidden]) .ai-picks__verdict")).toHaveCount(12); // 見える行は1文を持つ
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("トップ: 3件だけ作る（全件を置かない）", async ({ page }) => {
  const card = await open(page, "/");
  await expect(card.getByTestId("ai-picks-row")).toHaveCount(3);
});
