import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「この日の水面傾向」（VenueDayWaterCard、会場の特徴のレーン、オーナー承認 2026-12-05）。
 *
 * - 今（最後に観測した直前情報）・数字3つ（1号艇の1着・万舟・3連単の平均配当）・#wind へのリンク（1R〜12R の帯は次の PR）
 * - 「1号艇の1着」は決まり手を見ない（逃げ以外の1着も数える）。母数は確定レース
 * - 12R の観測が最後なら「今」と言わず「12Rの直前情報」
 * - 結果も直前情報も無い日はカードを出さない。直前情報の取得の失敗は取得の失敗の部品（「データなし」にしない）
 *
 * Supabase の REST（races・race_results・race_conditions）と Edge API を page.route で差し替える（本番へ繋がない）。
 */

const DATE = "2026-09-28";
const VENUE = 24;
const id = (n) => `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`;

const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: id(n),
    venueCode: VENUE,
    raceNumber: n,
    startTime: `${10 + Math.floor(n / 2)}:${n % 2 ? "30" : "00"}`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

// 1R〜8R が確定。1号艇の1着は 1・2（抜き）・4・5（恵まれ）・7 の5回、逃げは 1・4・7 の3回。万舟は 3R の1回
const RESULTS = [
  [1, 1, "逃げ", 1200], [2, 1, "抜き", 2400], [3, 3, "まくり", 15600], [4, 1, "逃げ", 900],
  [5, 1, "恵まれ", 3100], [6, 4, "差し", 4300], [7, 1, "逃げ", 1100], [8, 2, "差し", 2500],
].map(([n, rank1, technique, payout]) => ({
  race_id: id(n), rank1, payout_trio: payout, winning_technique: technique, race_status: null,
  actual_course_1: null, actual_course_2: null, actual_course_3: null, actual_course_4: null, actual_course_5: null, actual_course_6: null,
}));

// 直前情報: 1R〜9R。DB の風向は公式の画面の矢印の番号（「東」＝追い風、「西」＝向かい風、「北」＝横風）
const cond = (n, dir, speed, wave, hhmm) => ({
  race_id: id(n), wind_direction: dir, wind_speed: speed, wave_height: wave, weather_observed_at: `${DATE}T${hhmm}:00+09:00`,
});
const CONDITIONS = [
  cond(1, "東", 1, 1, "10:20"), cond(2, "東", 2, 1, "10:50"), cond(3, "北", 1, 1, "11:20"), cond(4, "無風", 0, 1, "11:50"),
  cond(5, "西", 2, 2, "12:20"), cond(6, "西", 3, 2, "12:50"), cond(7, "西", 3, 3, "13:20"), cond(8, "西", 4, 3, "13:50"),
  cond(9, "西", 4, 3, "14:20"),
];

async function open(page, { conditions = CONDITIONS, results = RESULTS, conditionsStatus = 200 } = {}) {
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData() }));
  await page.route("**/rest/v1/races?**", (route) => route.fulfill({ json: Array.from({ length: 12 }, (_, i) => ({ race_id: id(i + 1) })) }));
  await page.route("**/rest/v1/race_results?**", (route) => route.fulfill({ json: results }));
  await page.route("**/rest/v1/race_conditions?**", (route) =>
    conditionsStatus === 200 ? route.fulfill({ json: conditions }) : route.fulfill({ status: conditionsStatus, json: { message: "boom" } }),
  );
  await page.goto(`/venue/${VENUE}`);
  await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
}

test("今・数字3つ・#wind へのリンク", async ({ page }) => {
  await open(page);
  const card = page.getByTestId("venue-day-water-card");
  await expect(card).toBeVisible({ timeout: 20000 });
  // (1) 今: 最後に観測した 9R（向かい風 4m・波 3cm）
  const now = card.getByTestId("venue-day-water-now");
  await expect(now).toContainText("向かい風 4m");
  await expect(now).toContainText("波 3cm");
  await expect(now).toContainText("今（9R 14:20 の観測）");
  // (3) 数字3つ: 1号艇の1着は決まり手によらず 5/8（逃げだけなら 3/8）。万舟 1/8、平均配当
  const tiles = card.getByTestId("venue-day-water-tiles");
  await expect(tiles).toContainText("5/8");
  await expect(tiles).toContainText("1号艇の1着");
  await expect(tiles).toContainText("1/8");
  await expect(tiles).toContainText("¥3,888");
  // 押すと決まり手別・進入コース別の内訳
  await tiles.click();
  await expect(card).toContainText("決まり手別");
  // (4) #wind へのリンク
  const link = card.getByTestId("venue-day-water-link");
  await expect(link).toContainText("向かい風・強（4m以上）のとき、1コースは");
  await expect(link).toHaveAttribute("href", "#wind");
});

test("12R の観測が最後なら「今」と言わず「12Rの直前情報」", async ({ page }) => {
  await open(page, { conditions: [...CONDITIONS, { ...cond(12, "東", 5, 4, "16:40") }] });
  const now = page.getByTestId("venue-day-water-now");
  await expect(now).toContainText("12Rの直前情報（16:40 の観測）", { timeout: 20000 });
  await expect(now).not.toContainText("今（");
  await expect(now).toContainText("追い風 5m");
});

test("横風 5m のリンクは風の表の区分名（弱い・横風）と、強さを問わない補足", async ({ page }) => {
  await open(page, { conditions: [...CONDITIONS, { ...cond(10, "北", 5, 4, "15:00") }] });
  await expect(page.getByTestId("venue-day-water-now")).toContainText("横風 5m", { timeout: 20000 });
  await expect(page.getByTestId("venue-day-water-link")).toContainText("弱い・横風（強さを問わず横風か1m以下）のとき");
});

test("結果も直前情報も無い日はカードを出さない", async ({ page }) => {
  await open(page, { conditions: [], results: [] });
  await expect(page.getByTestId("venue-course-section")).toBeAttached({ timeout: 20000 });
  await expect(page.getByTestId("venue-day-water-card")).toHaveCount(0);
});

test("直前情報の取得に失敗したら取得の失敗の部品を出す（「データなし」にしない）", async ({ page }) => {
  await open(page, { conditionsStatus: 500 });
  await expect(page.locator(".vdw-card").getByRole("button", { name: /再読み込み/ })).toBeVisible({ timeout: 20000 });
});
