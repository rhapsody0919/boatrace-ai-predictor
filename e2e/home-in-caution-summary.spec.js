import { test, expect } from "./fixtures.js";

// トップの今日のイン崩れ注意度は要約（崩れやすい・堅めを3件ずつ）にし、全部は /today に任せる
// （導線の直し 2026-12-01、取りまとめの判断「注意度はトップ要約・/today 詳細」）。/today は ja 専用なので導線も ja だけ。
// データの差し替えは e2e/in-caution-lists.spec.js と同じ形（?caution=1、時計を固定）
test.describe.configure({ timeout: 180_000 });

const VENUE_CODE = 2;
const DATE = "2026-09-29";
const raceIdOf = (n) => `${DATE}-${String(VENUE_CODE).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const ic = (pct, level) => ({
  pct, n: 30000, nonWin: 15000, level, gapCents: -100, band: -2, round: "other",
  boat1WinRate: 5, topOtherBoat: 2, topOtherWinRate: 6, basePct: 45, absentBoats: [],
  lowSample: false, through: "2026-09-28", def: "gapband-r-v1",
});
// 崩れやすい6レース（60〜85%）と堅め6レース（20〜30%）。どちらも3件を超える
const RACES = [
  ...[85, 80, 75, 70, 65, 60].map((pct, i) => ({ raceNo: i + 1, inCaution: ic(pct, "high") })),
  ...[20, 22, 24, 26, 28, 30].map((pct, i) => ({ raceNo: i + 7, inCaution: ic(pct, "low") })),
];

const todayResponse = () => ({
  success: true,
  scrapedAt: new Date().toISOString(),
  data: [
    {
      place_cd: VENUE_CODE,
      place_name: "戸田",
      races: RACES.map((r) => ({
        raceNo: r.raceNo, startTime: `${10 + r.raceNo}:00`, date: DATE, placeCd: VENUE_CODE, raceGrade: null,
        cancellationStatus: null, seriesDay: null, isFinalDay: null, raceTitle: null, raceStage: null, result: null,
        inCaution: r.inCaution, volatility: { percentile: 0.5, isFallback: false, level: "standard" },
        turnPrediction: null, racers: [],
      })),
    },
  ],
});

async function setup(page, lang) {
  await page.clock.setFixedTime(new Date("2026-09-29T09:00:00+09:00"));
  await page.addInitScript((l) => localStorage.setItem("boatai-language", l), lang);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/races/today**", (route) => route.fulfill({ json: todayResponse() }));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: { races: [] } }));
  await page.route("**/rest/v1/rpc/get_today_races*", (route) =>
    route.fulfill({ status: 200, json: todayResponse() }),
  );
}

test("トップの注意度は崩れやすい・堅めを3件ずつにし、全部は本日のデータ一覧の注意度の欄へ", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page, "ja");
  await page.goto("/?caution=1");
  const section = page.locator(".volatility-highlights");
  await expect(section).toBeVisible({ timeout: 30000 });
  const columns = await section
    .locator(".volatility-highlights__column")
    .evaluateAll((cols) => cols.map((col) => [...col.querySelectorAll("a")].map((a) => a.getAttribute("href"))));
  expect(columns).toEqual([
    [1, 2, 3].map((n) => `/race/${raceIdOf(n)}?tab=aiPrediction`),
    [7, 8, 9].map((n) => `/race/${raceIdOf(n)}?tab=aiPrediction`),
  ]);
  const all = section.getByRole("link", { name: "崩れやすい・堅めの全レースを見る →" });
  await expect(all).toHaveAttribute("href", "/today#in-caution");
  const box = await all.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  // 375px でも1行（「→」だけが次の行に落ちない。ファン評価の後の撮り直しで見つけた）
  const lines = await all.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines).toBe(1);
});

test("英語のトップには /today への導線を出さない（/today は ja 専用）", async ({ page }) => {
  await setup(page, "en");
  await page.goto("/en/?caution=1");
  const section = page.locator(".volatility-highlights");
  await expect(section).toBeVisible({ timeout: 30000 });
  await expect(section.locator('a[href^="/today"]')).toHaveCount(0);
});

// 行き先 /today#in-caution は、データの後に出る注意度の欄の頭に着く（ファン評価 #4013: /today の頭は注目レースで、欄は画面の外だった）。
// /today の差し替えは e2e/today-in-caution-list.spec.js と同じ形
const DIGEST_DATE = "2026-11-20";
const digestRace = (venue, no, hhmm, pct, level) => ({
  race_id: `${DIGEST_DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  venue_code: venue, race_number: no, start_time: `${hhmm}:00`, pct, n: 12000 + no, level, round: "other",
});
const DIGEST_RACES = [
  ...[1, 3, 5, 7, 9, 11].map((no, i) => digestRace(4, no, `1${i}:10`, 60 + i, "high")),
  ...[2, 4, 6].map((no, i) => digestRace(2, no, `1${i}:40`, 25 + i, "low")),
];

test("「崩れやすい・堅めの全レースを見る」の行き先は、/today の注意度の欄の頭に着く", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/rest/v1/morning_digest_days*", (route) =>
    route.fulfill({
      json: {
        digest_date: DIGEST_DATE, generated_at: `${DIGEST_DATE}T00:00:00Z`, window_days: 362,
        flying_data_complete: true, suppressed_venues: [],
        notes: { inCaution: { version: 1, through: "2026-11-19", basePct: 45, racesTotal: 9, counted: DIGEST_RACES.length, races: DIGEST_RACES } },
      },
    }),
  );
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  await page.goto(`/today?date=${DIGEST_DATE}#in-caution`);
  const section = page.getByTestId("today-in-caution");
  await expect(section).toBeVisible({ timeout: 30000 });
  await expect
    .poll(() =>
      section.evaluate((el) => {
        const header = document.querySelector(".app-header")?.getBoundingClientRect().bottom ?? 0;
        const top = el.getBoundingClientRect().top;
        return top >= header - 1 && top <= header + 40;
      }),
    )
    .toBe(true);
});
