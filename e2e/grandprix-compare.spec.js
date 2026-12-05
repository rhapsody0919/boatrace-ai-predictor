// グランプリの特集（/grandprix）の「出場18人の比べ」（オーナー 2026-12-04）。選手ごとの公式の期別成績（全期）を固定の行に差し替える。
// 平均ST は早い順に順位（同じ値は同率）、1コースの1着率は高い順で順位を付けない。?racer= か行を押すと1人を太く。取得の失敗は失敗と出す
import { test, expect } from "./fixtures.js";
import { PRIZE_RANKING } from "../src/data/grandPrixFeature.js";

const RACERS = PRIZE_RANKING.racers;
const PERIODS = [
  [2027, 1, "2026-05-01", "2026-10-31"],
  [2026, 2, "2025-11-01", "2026-04-30"],
  [2026, 1, "2025-05-01", "2025-10-31"],
];
// i 番目の選手: 2コースの平均ST は2人ずつ同じ（0.10, 0.10, 0.11, 0.11, …）。1コースは1期25走で 10+i 勝。
// 16番目（i=16）は1コースが1期3走（3期で9走 → 10走未満）、17番目（i=17）は行なし
const rowsOf = (i) =>
  i === 17
    ? []
    : PERIODS.map(([y, n, from, to]) => {
        const c1 = i === 16 ? 3 : 25;
        return {
          period_year: y, period_no: n, calc_from: from, calc_to: to, starts: c1 + 20,
          c1_entries: c1, c1_p1: Math.min(c1, 10 + i), c1_p2: 0, c1_p3: 0, c1_avg_st: 0.12,
          c2_entries: 20, c2_p1: 0, c2_p2: 0, c2_p3: 0, c2_avg_st: 0.1 + Math.floor(i / 2) * 0.01,
        };
      });

async function routePeriods(page, { fail = false } = {}) {
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    const id = url.match(/racer_id=eq\.(\d+)/)?.[1];
    if (!id || !url.includes("c1_entries")) return route.fallback();
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({ json: rowsOf(RACERS.findIndex((r) => r.toban === Number(id))) });
  });
}

const section = (page) => page.locator("section[aria-labelledby=gp-compare-h]");

test("平均ST は早い順に同率つきの順位、1コースの1着率は高い順で順位なし、10走未満と記録なしは末尾", async ({ page }) => {
  await routePeriods(page);
  await page.goto("/grandprix");
  const sec = section(page);
  const items = sec.locator("[data-toban]");
  await expect(items).toHaveCount(RACERS.length, { timeout: 30000 });
  await expect(sec).toContainText("集計 2025/05/01〜2026/10/31（公式の期別成績 2026年前期〜2027年前期の合算）");
  await expect(sec).toContainText("出場17人の中の順位");

  // 1人目（i=0）: 1コース 3期で 75走（ST の重みは 75＋60）。1・2人目は同じ値で同率1位、3人目は同率3位
  await expect(items.nth(0)).toHaveAttribute("data-toban", String(RACERS[0].toban));
  await expect(items.nth(0)).toContainText("同率1位");
  await expect(items.nth(1)).toContainText("同率1位");
  await expect(items.nth(2)).toContainText("同率3位");
  await expect(items.nth(0)).toContainText("135走");
  await expect(items.last()).toHaveAttribute("data-toban", String(RACERS[17].toban));
  await expect(items.last()).toContainText("記録なし");

  // 1コース: 高い順（i=15 が 25走中25勝で先頭）、「位」は出さない。10走未満（i=16）は末尾の手前
  await sec.getByRole("tab", { name: "進入1コースの1着率" }).click();
  await expect(items.first()).toHaveAttribute("data-toban", String(RACERS[15].toban));
  await expect(items.first()).toContainText("100.0%");
  await expect(items.first()).toContainText("75走");
  await expect(sec.locator(".gpc-rank")).toHaveText(Array(RACERS.length).fill(""));
  await expect(items.nth(16)).toContainText("10走未満");

  // 375px で横にはみ出さない
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("?racer= の選手を太く出し、行を押すと選び直す", async ({ page }) => {
  await routePeriods(page);
  await page.goto(`/grandprix?racer=${RACERS[3].toban}`);
  const sec = section(page);
  await expect(sec.locator(".gpc-row--on")).toHaveAttribute("data-toban", String(RACERS[3].toban), { timeout: 30000 });
  await sec.locator(`[data-toban="${RACERS[5].toban}"] .gpc-track`).click();
  await expect(sec.locator(".gpc-row--on")).toHaveAttribute("data-toban", String(RACERS[5].toban));
  await expect(page).toHaveURL(new RegExp(`racer=${RACERS[5].toban}`));
  await sec.locator(`[data-toban="${RACERS[5].toban}"] .gpc-track`).click();
  await expect(sec.locator(".gpc-row--on")).toHaveCount(0);
});

test("期別成績の取得に失敗したら、失敗と再読み込みを出す", async ({ page }) => {
  await routePeriods(page, { fail: true });
  await page.goto("/grandprix");
  const sec = section(page);
  await expect(sec.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
  await expect(sec.getByRole("button", { name: "再読み込み" })).toBeVisible();
});
