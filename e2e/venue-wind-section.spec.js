import { test, expect } from "./fixtures.js";
import { readFileSync } from "node:fs";

/**
 * 会場の特徴のカードの「風の向きと強さで、1コースの1着率は変わる？」（VenueWindSection、会場の特徴のレーン 2026-12-06）。
 *
 * - 大村: id="wind" の節に5区分。値は分析ツールと同じ JSON の会場の行。1,000レース未満（追い風・強）は参考値の点線
 * - /venue/24#wind で着くと節が画面に入る（記事・「この日の水面傾向」のリンクの行き先）
 * - JSON が読めない: 取得の失敗の部品を出し、「データなし」にしない
 *
 * レースの並びは Edge API を差し替えて固定する（venue-tide-section.spec.js と同じ形）。
 */

const STATS = JSON.parse(readFileSync(new URL("../public/data/weather-in-escape.json", import.meta.url), "utf8"));
const DATE = "2026-09-28";

const edgeData = (venue) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: `${DATE}-${String(venue).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
    venueCode: venue,
    raceNumber: n,
    startTime: `${10 + Math.floor(n / 2)}:${n % 2 ? "30" : "00"}`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

async function open(page, venue, hash = "") {
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData(venue) }));
  await page.goto(`/venue/${venue}${hash}`);
  await expect(page.getByTestId("venue-course-section")).toBeAttached({ timeout: 20000 });
}

test("大村: 5区分を JSON の値で並べ、1,000レース未満は参考値の点線", async ({ page }) => {
  await open(page, 24);
  const section = page.locator("#wind");
  await expect(section).toBeVisible({ timeout: 20000 });
  await expect(section.locator("h3")).toContainText("風の向きと強さで、1コースの1着率は変わる？");
  const v = STATS.venues["24"];
  await expect(section).toContainText(`大村の平均 ${v.rate.toFixed(1)}%`);
  const rows = section.getByTestId("venue-wind-row");
  // 期間・母数は「?」の頭の「集計期間」の行（オーナー 2026-12-06「集計期間は hover に」）
  await section.locator("h3 .term-hint__button").click();
  await expect(page.getByRole("note")).toContainText(`集計期間: ${STATS.period.from}〜${STATS.period.to}・${v.n.toLocaleString("en-US")}レース`);
  await page.keyboard.press("Escape");
  // 直前情報の風向との対応（大村の追い風は南〜西、向かい風は北〜東。src/pure/windSector.js の会場の向き）
  // 範囲は改行させないため文字の間に WORD JOINER（U+2060）を挟む。取り除いて比べる
  const compass = (await section.getByTestId("venue-wind-compass").textContent()).replaceAll("\u2060", "");
  expect(compass).toContain("大村の追い風は南〜西、向かい風は北〜東");
  const keys = ["head_strong", "head", "calm_cross", "tail", "tail_strong"].filter((k) => v.bins[k].n >= 300);
  await expect(rows).toHaveCount(keys.length);
  for (let i = 0; i < keys.length; i += 1) {
    const b = v.bins[keys[i]];
    await expect(rows.nth(i)).toHaveAttribute("data-bin", keys[i]);
    await expect(rows.nth(i)).toContainText(`${b.rate.toFixed(1)}%`);
    await expect(rows.nth(i)).toContainText(`${b.n.toLocaleString("en-US")}レース`);
    await expect(rows.nth(i).locator(".compare-bar--few")).toHaveCount(b.n < 1000 ? 1 : 0);
  }
  await expect(section).toContainText("今日の結果を保証するものではありません");
});

test("桐生: 300レース未満の区分（向かい風・強）は値を出さず件数だけの行", async ({ page }) => {
  await open(page, 1);
  const section = page.locator("#wind");
  await expect(section).toBeVisible({ timeout: 20000 });
  const b = STATS.venues["1"].bins.head_strong;
  expect(b.n).toBeLessThan(300);
  const row = section.locator('[data-bin="head_strong"]');
  await expect(row).toContainText(`${b.n.toLocaleString("en-US")}レース`);
  await expect(row).toContainText("件数が少ないため表示しません");
  await expect(row.locator(".compare-bar")).toHaveCount(0);
});

test("/venue/24#wind で着くと風の節が画面に入る", async ({ page }) => {
  await open(page, 24, "#wind");
  const section = page.locator("#wind");
  await expect(section).toBeVisible({ timeout: 20000 });
  // 次のレースへの自動スクロールでなく、節へ着く（VenueRaceListPageScroll.js の useLandingScroll の hash）
  await expect(section).toBeInViewport({ timeout: 10000 });
});

test("JSON が読めないときは取得の失敗を出し、「データなし」にしない", async ({ page }) => {
  await page.route("**/data/weather-in-escape.json", (route) => route.fulfill({ status: 500, body: "" }));
  await open(page, 24);
  await expect(page.getByText("風と1コースの1着率の集計を読み込めませんでした。")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#wind")).toHaveCount(0);
});
