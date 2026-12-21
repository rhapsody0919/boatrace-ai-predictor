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
  // そろえた差は折りたたみの中（初見では閉じている）。開くと指標ごとに pt で
  const adjusted = section.getByTestId("venue-tide-adjusted");
  await expect(adjusted.locator("summary")).toHaveText("レース番号・月・1号艇の強さをそろえた差");
  await expect(adjusted).not.toHaveAttribute("open", "");
  await adjusted.locator("summary").click();
  await expect(adjusted).toContainText("1コースの1着率: そのまま \u22121.7／+2.2pt、そろえると \u22120.7／+1.3pt（2024年以降 \u22120.2／+0.5pt）。");
  await expect(adjusted).toContainText("まくり: そろえると +1.4／\u22122.4pt（2024年以降 +0.8／\u22122.0pt）。");
  await expect(section).not.toContainText("ポイント");
  // 折りたたみの中は棒と同じ並び（まくり → 1コース）で1行ずつ
  const lines = adjusted.locator(".venue-tide-adjusted__line");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(1)).toContainText("まくり:");
  await expect(lines.nth(2)).toContainText("1コースの1着率:");
  // 予想の材料の一文は表より上（今日の潮の直後の位置）
  const aucAbove = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="venue-tide-auc"]');
    const b = document.querySelector('[data-testid="venue-tide-makuri"]');
    return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(aucAbove).toBe(true);
  // 縦線・棒の右端・pt の意味は指標名の横に1回（まくり 20.6% → 30%、1コース 48.4% → 70%）
  await expect(section.getByTestId("venue-tide-makuri").locator(".venue-tide-metric__scale")).toHaveText("縦線は全体、棒の右端は 30%、pt は全体との差");
  await expect(section.getByTestId("venue-tide-c1win").locator(".venue-tide-metric__scale")).toHaveText("縦線は全体、棒の右端は 70%、pt は全体との差");
  // 太字の行は名前も太い。太字でない行の率は細い
  const weight = (loc) => loc.evaluate((el) => Number(getComputedStyle(el).fontWeight));
  const mk = section.getByTestId("venue-tide-makuri").getByTestId("venue-tide-row");
  expect(await weight(mk.nth(1).locator(".venue-tide-row__label"))).toBeGreaterThanOrEqual(700);
  const c1 = section.getByTestId("venue-tide-c1win").getByTestId("venue-tide-row");
  expect(await weight(c1.nth(1).locator(".venue-tide-row__value strong"))).toBeLessThan(700);
  // 集計期間と、決まり手・コース別の表（直近1年）と期間が違う断りは「?」の中（オーナーの決め 12/3）
  const to = new Date(Date.parse(`${STATS.period.toExclusive}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  await section.locator("h3 .term-hint__button").click();
  const hint = page.locator(".term-hint__popover");
  await expect(hint).toContainText(`${STATS.period.from.slice(0, 7)}〜${to}`);
  await expect(hint).toContainText("決まり手・進入コース別の表（直近1年）とは期間が違うため");
  await section.locator("h3 .term-hint__button").click();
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
  await expect(section.getByTestId("venue-tide-substitute")).toContainText("小松島（会場の水域の外にある代用の地点");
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
