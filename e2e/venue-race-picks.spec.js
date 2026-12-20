import { test, expect } from "./fixtures.js";

/**
 * 会場ページの各レースの「AI の1着の見込み」（承認モック docs/design/venue-ai-picks/mock/、オーナー 2026-12-20）。
 *   - 出走表の下に艇番の順の6マス（1着の見込みの%）。いちばん高い艇だけ枠（同じ値は艇番の小さい方）
 *   - 終わったレースにも朝の見込みを残し、枠は付けない（当たり外れの印にしない）
 *   - 見込みの無いレース（4R）は何も出さない。断りは最初のパネルに1回、精度・的中率・回収率は言わない
 *   - 押すとレース詳細の AI予想タブ。375px で横にはみ出さない
 * 時計は JST 14:00 に固定し、Edge API と Supabase REST を差し替える（venue-race-block.spec.js と同じ並び）。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-09-28";
const VENUE = 5;
const idOf = (n) => `${DATE}-05-${String(n).padStart(2, "0")}`;
const startOf = (n) => {
  const m = 10 * 60 + 30 + (n - 1) * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const WIN = {
  1: [0.38, 0.21, 0.1, 0.19, 0.07, 0.05], // 結果のあるレース（最大は1号艇）
  2: [0.2, 0.2, 0.2, 0.2, 0.1, 0.1], // 同じ値は小さい艇番
  3: [0.27, 0.23, 0.05, 0.13, 0.18, 0.14],
};
const entry = (i) => ({ number: i, name: `選手${i}`, grade: "B1" });
const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: [1, 2, 3, 4].map((n) => ({
    raceId: idOf(n),
    venueCode: VENUE,
    raceNumber: n,
    startTime: startOf(n),
    raceStage: "一般戦",
    entries: [1, 2, 3, 4, 5, 6].map(entry),
    predictions: {},
    exhibitionData: [],
    result: n === 1 ? { rank1: 4, rank2: 2, rank3: 1, payoutTrio: 8450, winningTechnique: "まくり" } : null,
  })),
});

async function open(page, width) {
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(new Date(`${DATE}T14:00:00+09:00`));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (r) =>
    r.fulfill({ json: Object.entries(WIN).map(([n, p_win]) => ({ race_id: idOf(Number(n)), p_win })) }),
  );
  await page.route("**/rest/v1/races?*", (r) =>
    r.fulfill({
      json: [1, 2, 3, 4].map((n) => ({ race_id: idOf(n), venue_code: VENUE, race_number: n, start_time: `${startOf(n)}:00`, cancellation_status: null })),
    }),
  );
  await page.route("**/api/predictions/**", (r) => r.fulfill({ json: edgeData() }));
  await page.goto(`/venue/${VENUE}`);
  await expect(page.locator(".race-grid > .race-card")).toHaveCount(4, { timeout: 30000 });
  return page.locator(".race-grid > .race-card");
}

test("6マス・枠（最大の艇だけ）・終わったレースは枠なし・見込みの無いレースは出さない・断りは1回", async ({ page }) => {
  const cards = await open(page, 375);
  const picks = (n) => cards.nth(n - 1).getByTestId("venue-race-picks");
  // 1R: 終わったレース。朝の見込みは残るが枠は付けない
  await expect(picks(1).getByRole("img")).toHaveCount(6, { timeout: 30000 });
  await expect(picks(1).locator(".venue-picks__cell--fav")).toHaveCount(0);
  await expect(picks(1).getByRole("img").first()).toHaveAttribute("aria-label", "1号艇 1着の見込み 38%");
  // 2R: 同じ値は小さい艇番に枠（丸めた値が並ぶので小数1桁）
  await expect(picks(2).locator(".venue-picks__cell--fav")).toHaveCount(1);
  await expect(picks(2).getByRole("img").first()).toHaveAttribute("aria-label", "1号艇 1着の見込み 20.0%（いちばん高い）");
  // 3R: 枠は1号艇だけ
  await expect(picks(3).locator(".venue-picks__cell--fav")).toHaveCount(1);
  await expect(picks(3).getByRole("img").first()).toHaveAttribute("aria-label", /（いちばん高い）/);
  // 4R: 見込みが無いレースは何も出さない
  await expect(picks(4)).toHaveCount(0);
  // 出走表の下に置く（出走表の後）
  const tableBottom = (await cards.nth(2).locator("table").first().boundingBox()).y;
  expect((await picks(3).boundingBox()).y).toBeGreaterThan(tableBottom);
  // 押すとレース詳細の AI予想タブ
  await expect(picks(3).getByTestId("venue-race-picks-link")).toHaveAttribute("href", `/race/${idOf(3)}?tab=aiPrediction`);
  // 断りは最初のカードに1回。精度・的中率・回収率は言わない
  await expect(page.getByTestId("venue-race-picks-note")).toHaveCount(1);
  await expect(picks(1).getByTestId("venue-race-picks-note")).toContainText("結果を保証するものではありません");
  await expect(picks(1).getByTestId("venue-race-picks-note")).toContainText("20歳以上");
  await expect(page.getByTestId("venue-race-picks").first()).not.toContainText(/的中率|回収率|精度/);
});

test("375px: 6マスが横にはみ出さない", async ({ page }) => {
  const cards = await open(page, 375);
  // 3R は整数の%、2R は同じ値が並んで小数1桁（20.0%）。どちらも収まる
  await expect(cards.nth(1).getByTestId("venue-race-picks").getByRole("img")).toHaveCount(6, { timeout: 30000 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
  // カードの中身（帯・出走表・ボタン）の右端は3枚とも同じ（同率の2R だけ右へはみ出さない）
  const rights = [];
  for (const i of [0, 1, 2]) {
    rights.push(await cards.nth(i).evaluate((el) => ["header", "table", ".venue-race-block__links a"].map((q) => Math.round((q === "header" ? el.querySelector(".race-card-header") : el.querySelector(q)).getBoundingClientRect().right))));
  }
  expect(rights[1]).toEqual(rights[0]);
  expect(rights[2]).toEqual(rights[0]);
  for (const i of [1, 2]) {
    const picks = cards.nth(i).getByTestId("venue-race-picks");
    const card = await cards.nth(i).boundingBox();
    expect(card.x + card.width).toBeLessThanOrEqual(375);
    const box = await picks.boundingBox();
    for (const cell of await picks.locator(".venue-picks__cell").all()) {
      const b = await cell.boundingBox();
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
    }
  }
});

test("取得が失敗したら、見込みなしにせず失敗を出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.clock.setFixedTime(new Date(`${DATE}T14:00:00+09:00`));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (r) => r.fulfill({ status: 500, json: { message: "boom" } }));
  await page.route("**/api/predictions/**", (r) => r.fulfill({ json: edgeData() }));
  await page.goto(`/venue/${VENUE}`);
  await expect(page.getByTestId("venue-race-picks").first()).toContainText("読み込めませんでした", { timeout: 30000 });
});
