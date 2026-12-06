import { test, expect } from "./fixtures.js";
import { readFileSync } from "node:fs";

/**
 * 会場の特徴のカードの「波の高さで、1コースの1着率は変わる？」（VenueWindSection の波、会場の特徴のレーン 2026-12-06）。
 *
 * - 大村: id="wave" に 0〜2・3〜5・6〜9cm の3行。値は public/data/weather-in-escape.json の waveVenues。6〜9cm は参考値の点線。
 *   表の上に「風の差が重なる」の断り
 * - 江戸川: 値を出せる区分が1つだけ（3〜5cm）なので、表の代わりに出さない理由の1行（黙って消さない）
 * - PC（1440px）で、波の表の幅は風の表と同じ（同じ物差しで棒を比べる）
 *
 * レースの並びは Edge API を差し替えて固定する（venue-wind-section.spec.js と同じ形）。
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

async function open(page, venue) {
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData(venue) }));
  await page.goto(`/venue/${venue}`);
  await expect(page.getByTestId("venue-course-section")).toBeAttached({ timeout: 20000 });
}

test("大村: 波の3区分を JSON の値で並べ、風の差が重なる断りと参考値の点線を出す", async ({ page }) => {
  await open(page, 24);
  const section = page.locator("#wave");
  await expect(section).toBeVisible({ timeout: 20000 });
  await expect(section.locator("h3")).toContainText("波の高さで、1コースの1着率は変わる？");
  await expect(section.getByTestId("venue-wave-overlap")).toContainText("風の差が重なっている");
  const v = STATS.waveVenues["24"];
  // 期間・母数は「?」の頭の「集計期間」の行（オーナー 2026-12-06「集計期間は hover に」）
  await section.locator("h3 .term-hint__button").click();
  await expect(page.getByRole("note")).toContainText(`集計期間: ${STATS.period.from}〜${STATS.period.to}・${v.n.toLocaleString("en-US")}レース`);
  await page.keyboard.press("Escape");
  await expect(section).toContainText(`大村の平均 ${v.rate.toFixed(1)}%`);
  const rows = section.getByTestId("venue-wave-row");
  await expect(rows).toHaveCount(3);
  const keys = ["w0_2", "w3_5", "w6_9"];
  for (let i = 0; i < 3; i += 1) {
    const b = v.bins[keys[i]];
    await expect(rows.nth(i)).toHaveAttribute("data-bin", keys[i]);
    await expect(rows.nth(i)).toContainText(`${b.rate.toFixed(1)}%`);
    await expect(rows.nth(i)).toContainText(`${b.n.toLocaleString("en-US")}レース`);
    await expect(rows.nth(i).locator(".compare-bar--few")).toHaveCount(b.n < 1000 ? 1 : 0);
  }
  await expect(section).toContainText("今日の結果を保証するものではありません");
});

test("江戸川: 値を出せる区分が1つだけなので、表の代わりに出さない理由の1行を出す", async ({ page }) => {
  await open(page, 3);
  await expect(page.locator("#wind")).toBeVisible({ timeout: 20000 });
  const omitted = page.getByTestId("venue-wave-omitted");
  await expect(omitted).toContainText("江戸川は、波の高さ0〜9cmのレースの100.0%が3〜5cmに集まり");
  // 10cm以上はこの比べ方の外。江戸川は全体の3分の1を超えるので、数と外す理由も書く（「1区分に集まる」だけでは事実と逆に読める）
  const outside = STATS.waveVenues["3"].n - STATS.waveVenues["3"].bins.w3_5.n;
  await expect(omitted).toContainText(`10cm以上の${outside.toLocaleString("en-US")}レース`);
  await expect(omitted).toContainText("この比べ方に入れていません");
  await expect(page.getByTestId("venue-wave-row")).toHaveCount(0);
});

test("1440px: 波の表の幅は風の表と同じ", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 1);
  await expect(page.locator("#wave")).toBeVisible({ timeout: 20000 });
  const wind = await page.locator("#wind").boundingBox();
  const wave = await page.locator("#wave").boundingBox();
  expect(Math.round(wave.width)).toBe(Math.round(wind.width));
});
