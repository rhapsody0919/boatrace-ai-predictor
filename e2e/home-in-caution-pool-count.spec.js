import { test, expect } from "./fixtures.js";

// トップの今日のイン崩れ注意度は3件ずつの要約なので、列の見出しの横に「何件のうちの上位か」を出す
// （取りまとめの判断 2026-12-02、母数を出す決まり）。母数は選んだのと同じ締切前のレース。
// データの差し替えは e2e/home-in-caution-summary.spec.js と同じ形（?caution=1、時計を固定）
test.describe.configure({ timeout: 180_000 });

const VENUE_CODE = 2;
const DATE = "2026-09-29";
const ic = (pct, level) => ({
  pct, n: 30000, nonWin: 15000, level, gapCents: -100, band: -2, round: "other",
  boat1WinRate: 5, topOtherBoat: 2, topOtherWinRate: 6, basePct: 45, absentBoats: [],
  lowSample: false, through: "2026-09-28", def: "gapband-r-v1",
});
// 9:00 の時点で 1R（9:00 締切）は締切済み。締切前は崩れやすい5（2〜6R）・堅め4（7〜10R）・中くらい1
const RACES = [
  { raceNo: 1, start: "09:00", inCaution: ic(90, "high") },
  ...[85, 80, 75, 70, 65].map((pct, i) => ({ raceNo: i + 2, start: `${11 + i}:00`, inCaution: ic(pct, "high") })),
  ...[20, 22, 24, 26].map((pct, i) => ({ raceNo: i + 7, start: `${16 + i}:00`, inCaution: ic(pct, "low") })),
  { raceNo: 11, start: "20:00", inCaution: ic(45, "mid") },
];

const todayResponse = () => ({
  success: true,
  scrapedAt: new Date().toISOString(),
  data: [
    {
      place_cd: VENUE_CODE,
      place_name: "戸田",
      races: RACES.map((r) => ({
        raceNo: r.raceNo, startTime: r.start, date: DATE, placeCd: VENUE_CODE, raceGrade: null,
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

const counts = (page) =>
  page.locator(".volatility-highlights--in-caution .volatility-highlights__pool-count").allTextContents();

test("列の見出しの横に、締切前の崩れやすい・堅めのレースが何件のうちの3件かを出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page, "ja");
  await page.goto("/?caution=1");
  await expect(page.locator(".volatility-highlights--in-caution")).toBeVisible({ timeout: 30000 });
  // 締切済みの 1R（崩れやすい）と中くらいの 11R は数えない
  expect(await counts(page)).toEqual(["締切前の崩れやすい5レース中", "締切前の堅め4レース中"]);
  // 札は1行で折り返さない
  const heights = await page
    .locator(".volatility-highlights--in-caution .volatility-highlights__pool-count")
    .evaluateAll((els) => els.map((el) => el.getClientRects().length));
  expect(heights).toEqual([1, 1]);
});

test("英語でも同じ母数で出す", async ({ page }) => {
  await setup(page, "en");
  await page.goto("/en/?caution=1");
  await expect(page.locator(".volatility-highlights--in-caution")).toBeVisible({ timeout: 30000 });
  expect(await counts(page)).toEqual(["of 5 upcoming upset-prone", "of 4 upcoming stable"]);
});

test("768px でも左右の列の1件目の高さがそろう（札が片方だけ次の行に落ちてずれない）", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await setup(page, "ja");
  await page.goto("/?caution=1");
  await expect(page.locator(".volatility-highlights--in-caution")).toBeVisible({ timeout: 30000 });
  const tops = await page
    .locator(".volatility-highlights--in-caution .volatility-highlights__column")
    .evaluateAll((cols) => cols.map((c) => Math.round(c.querySelector("li").getBoundingClientRect().top)));
  expect(tops).toHaveLength(2);
  expect(Math.abs(tops[0] - tops[1])).toBeLessThanOrEqual(1);
});
