import { test, expect } from "./fixtures.js";
import { readFileSync } from "node:fs";

/**
 * 会場の特徴のカードの「潮と成績」（VenueTideSection、3版のモック、オーナー承認 2026-12-04）。
 *
 * - 干満差のある会場（江戸川）: 水面の下に、まくりと1コースの1着率を全体・上げ潮・下げ潮の3行ずつ。
 *   太字は JSON の bold の行だけ（江戸川はまくりの上げ潮・下げ潮）。出典に気象庁の人が読むページの URL をリンクと文字で
 * - 代用の地点の会場（鳴門）: 「代用の地点」の行
 * - 干満差の無い会場（桐生）: 出さない
 * - JSON が読めない: 取得の失敗の部品を出し、「データなし」にしない
 *
 * レースの並びは Edge API を差し替えて固定する（venue-course-table.spec.js と同じ形）。
 */

const STATS = JSON.parse(readFileSync(new URL("../public/data/tide-venue-stats.json", import.meta.url), "utf8"));
const DATE = "2026-09-28";
const JMA = "https://www.data.jma.go.jp/kaiyou/db/tide/suisan/index.php";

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

test("江戸川: まくりと1コースの1着率を3行ずつ、太字は JSON の bold の行だけ、出典は気象庁のページ", async ({ page }) => {
  await open(page, 3);
  const section = page.getByTestId("venue-tide-section");
  await expect(section).toBeVisible({ timeout: 20000 });
  await expect(section.locator("h3")).toContainText("潮と成績");
  const v = STATS.venues["3"];
  for (const key of ["makuri", "c1win"]) {
    const rows = section.getByTestId(`venue-tide-${key}`).getByTestId("venue-tide-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(`${v.metrics[key].rate.toFixed(1)}%`);
    await expect(rows.nth(0)).toContainText(`${v.metrics[key].n.toLocaleString("en-US")}レース中`);
    const phases = ["rising", "falling"];
    for (let i = 0; i < 2; i += 1) {
      const r = v.metrics[key].rows[phases[i]];
      await expect(rows.nth(i + 1)).toContainText(`${r.rate.toFixed(1)}%`);
      await expect(rows.nth(i + 1)).toHaveClass(r.bold ? /is-bold/ : /^(?!.*is-bold)/);
    }
  }
  await expect(section.getByTestId("venue-tide-makuri").locator(".is-bold")).toHaveCount(2);
  await expect(section.getByTestId("venue-tide-c1win").locator(".is-bold")).toHaveCount(0);
  await expect(section.getByTestId("venue-tide-auc")).toContainText("測ったが");
  await expect(section.getByTestId("venue-tide-substitute")).toHaveCount(0);
  const links = section.getByTestId("venue-tide-source").locator(`a[href="${JMA}"]`);
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveText(JMA);
  await expect(links.first()).toHaveAttribute("rel", "noopener noreferrer");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("鳴門: 代用の地点の行と、予想の上積みを測っていない会場の一文", async ({ page }) => {
  await open(page, 14);
  const section = page.getByTestId("venue-tide-section");
  await expect(section).toBeVisible({ timeout: 20000 });
  await expect(section.getByTestId("venue-tide-substitute")).toContainText("小松島（代用の地点）");
  await expect(section.getByTestId("venue-tide-auc")).toHaveText("予想の材料としての上積みは未確認");
});

test("桐生（干満差なし）: 潮と成績を出さない", async ({ page }) => {
  await open(page, 1);
  await expect(page.getByTestId("venue-course-section")).toContainText("干満差は");
  await expect(page.getByTestId("venue-tide-section")).toHaveCount(0);
  await expect(page.getByText("潮位のデータを読み込めませんでした")).toHaveCount(0);
});

test("JSON が読めない: 取得の失敗の部品を出し、再読み込みで出る", async ({ page }) => {
  let failing = true;
  await page.route("**/data/tide-venue-stats.json", (route) =>
    failing ? route.fulfill({ status: 500, body: "stub failure" }) : route.fallback(),
  );
  await open(page, 3);
  const card = page.getByTestId("venue-course-section");
  await expect(card.locator(".inline-fetch-error")).toContainText("潮位のデータを読み込めませんでした", { timeout: 20000 });
  failing = false;
  await card.locator(".inline-fetch-error__retry").click();
  await expect(page.getByTestId("venue-tide-section")).toBeVisible({ timeout: 20000 });
});
