// グランプリの特集（/grandprix）の「出場18人のこの1年の優勝」（オーナー 2026-12-04、X の機能紹介の題材）。
// 応答は固定の行に差し替える。18人を獲得賞金の順に出し、優勝は新しい順・0回の人は「なし」で行を隠さない。取得の失敗は「なし」にしない
import { test, expect } from "./fixtures.js";
import { PRIZE_RANKING } from "../src/data/grandPrixFeature.js";

const RACERS = PRIZE_RANKING.racers;
const [A, B] = RACERS;
const ENTRIES = [
  { race_id: "2026-01-12-24-12", boat_number: 1, racer_id: A.toban },
  { race_id: "2026-08-20-12-12", boat_number: 2, racer_id: A.toban },
  { race_id: "2026-08-19-12-11", boat_number: 1, racer_id: A.toban },
  { race_id: "2026-08-20-12-12", boat_number: 1, racer_id: B.toban },
];
const CONDITIONS = [
  { race_id: "2026-01-12-24-12", race_stage: "優勝戦", race_title: null },
  { race_id: "2026-08-20-12-12", race_stage: "優勝戦", race_title: "ＳＧ第７２回ボートレースメモリアル" },
  { race_id: "2026-08-19-12-11", race_stage: "準優勝戦", race_title: null },
];
const RESULTS = [
  { race_id: "2026-01-12-24-12", rank1: 1, race_status: "normal" },
  { race_id: "2026-08-20-12-12", rank1: 2, race_status: "normal" },
];
const RACES = [
  { race_id: "2026-01-12-24-12", venue_code: 24, race_grade: null },
  { race_id: "2026-08-20-12-12", venue_code: 12, race_grade: "SG" },
];
const SERIES = [
  { venue_code: 24, start_date: "2026-01-07", end_date: "2026-01-12", title: "大村の新春の節", grade: "G1" },
];

async function routeWins(page, { fail = false } = {}) {
  const reply = (match, rows) => (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!match(url)) return route.fallback();
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({ json: rows });
  };
  await page.route("**/rest/v1/race_entries*", reply((u) => u.includes("racer_id=in."), ENTRIES));
  await page.route("**/rest/v1/race_conditions*", reply((u) => u.includes("race_stage=like."), CONDITIONS));
  await page.route("**/rest/v1/race_series*", reply((u) => u.includes("title") && u.includes("start_date=gte."), SERIES));
  await page.route("**/rest/v1/race_results*", reply((u) => u.includes("race_status"), RESULTS));
  await page.route("**/rest/v1/races*", reply((u) => u.includes("race_grade"), RACES));
}

test("18人を獲得賞金の順に出し、優勝戦の1着だけを新しい順に、0回の人は「なし」で出す", async ({ page }) => {
  await routeWins(page);
  await page.goto("/grandprix");
  const sec = page.locator("section[aria-labelledby=gp-wins-h]");
  const items = sec.locator("[data-toban]");
  await expect(items).toHaveCount(RACERS.length, { timeout: 30000 });
  await expect(items.first()).toHaveAttribute("data-toban", String(A.toban));
  await expect(sec).toContainText(/期間 \d{4}\/\d{2}\/\d{2}〜\d{4}\/\d{2}\/\d{2}（優勝戦の日）/);
  await expect(sec).toContainText("この1年に優勝した人 1人");

  // 1人目: 2回（準優勝戦の1着は数えない）。新しい順。節の名前が無い走は race_series の名前と格で補う
  const first = items.first();
  await expect(first).toContainText("優勝 2回");
  const wins = first.locator("[data-race-id]");
  await expect(wins).toHaveCount(2);
  await expect(wins.nth(0)).toContainText("2026/08/20");
  await expect(wins.nth(0)).toContainText("住之江");
  await expect(wins.nth(0)).toContainText("SG");
  await expect(wins.nth(0)).toContainText("SG第72回ボートレースメモリアル");
  await expect(wins.nth(1)).toContainText("2026/01/12");
  await expect(wins.nth(1)).toContainText("大村");
  await expect(wins.nth(1)).toContainText("G1");
  await expect(wins.nth(1)).toContainText("大村の新春の節");

  // 2人目は優勝戦で2着なので「なし」。行は隠さない
  await expect(items.nth(1)).toContainText("なし");
  await expect(items.nth(1).locator("[data-race-id]")).toHaveCount(0);

  // 名前は選手のページへ
  await expect(first.getByRole("link", { name: A.name })).toHaveAttribute("href", `/racer/${A.toban}`);

  // 375px で横にはみ出さない
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("優勝の取得に失敗したら、「なし」にせず失敗と再読み込みを出す", async ({ page }) => {
  await routeWins(page, { fail: true });
  await page.goto("/grandprix");
  const sec = page.locator("section[aria-labelledby=gp-wins-h]");
  await expect(sec.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
  await expect(sec.getByRole("button", { name: "再読み込み" })).toBeVisible();
  await expect(sec).not.toContainText("なし");
});
