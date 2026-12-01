// グランプリの特集（/grandprix）の出場18人の公式の期ごとの成績（オーナー 2026-12-01「特集に足す」）。
// 値は公式の期別成績（racer_period_stats）を固定の応答に差し替えて確かめる。取得に失敗したら「記録なし」にせず失敗と再読み込みを出す
import { test, expect } from "./fixtures.js";
import { EDITION, PRIZE_RANKING } from "../src/data/grandPrixFeature.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

const RACERS = PRIZE_RANKING.racers;
// 期 j（0 が一番古い）の勝率。偶数番目の選手は上げ、奇数番目は下げる
const winOf = (i, j) => 6 + (i % 5) * 0.3 + (i % 2 === 0 ? j * 0.2 : -j * 0.1);

async function routePeriods(
  page,
  { fail = false, latestImported = true } = {},
) {
  const ps = periodsEndedBefore(EDITION.startDate, 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: latestImported ? [{ racer_id: 1 }] : [] });
    const rows = RACERS.flatMap((r, i) =>
      ps.map((p, k) => ({
        racer_id: r.toban,
        period_year: p.periodYear,
        period_no: p.periodNo,
        calc_from: p.calcFrom,
        calc_to: p.calcTo,
        win_rate: Number(winOf(i, 4 - k).toFixed(2)),
        top2_rate: 40 + i,
        avg_st: 0.15,
        starts: 90 + i,
        finals: 1,
        wins: 0,
        grade: "A1",
      })),
    );
    return route.fulfill({ json: rows });
  });
}

test("出場18人の期ごとの勝率を獲得賞金の順に出し、最後の期の値・出走数と前の期との差を出す", async ({
  page,
}) => {
  await routePeriods(page);
  await page.goto("/grandprix");
  const sec = page.locator("section[aria-labelledby=gp-trend-h]");
  const items = sec.locator("[data-toban]");
  await expect(items).toHaveCount(RACERS.length, { timeout: 30000 });
  await expect(items.first()).toHaveAttribute(
    "data-toban",
    String(RACERS[0].toban),
  );
  await expect(items.first()).toContainText(winOf(0, 4).toFixed(2));
  await expect(items.first()).toContainText("90走");
  await expect(items.first()).toContainText("+0.20");
  await expect(items.nth(1)).toContainText("−0.10");
  await expect(sec).toContainText(
    "全国勝率が前の期（25/11〜26/04）より高い人 9人・低い人 9人",
  );
  await expect(sec).toContainText("5期");
  await expect(sec).not.toContainText("▲");

  // 18本を1枚に重ね、番号を押した1人だけ太く出す（もう一度押すと外す）
  await expect(sec.locator("[data-toban-line]")).toHaveCount(RACERS.length);
  await items.nth(4).locator(".gpt-pick").click();
  await expect(sec.locator(".gpo-line--on")).toHaveAttribute(
    "data-toban-line",
    String(RACERS[4].toban),
  );
  await expect(sec.locator(".gpo-line--off")).toHaveCount(RACERS.length - 1);
  await items.nth(4).locator(".gpt-pick").click();
  await expect(sec.locator(".gpo-line--on")).toHaveCount(0);

  // 2連対率に切り替えると % で出す
  await sec.getByRole("tab", { name: "2連対率" }).click();
  await expect(items.first()).toContainText("40.0%");

  // 375px で横にはみ出さない
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("直前の期を取り込む前は、その前の期までの4期を出して断りを出す", async ({
  page,
}) => {
  await routePeriods(page, { latestImported: false });
  await page.goto("/grandprix");
  const sec = page.locator("section[aria-labelledby=gp-trend-h]");
  await expect(sec).toContainText("4期", { timeout: 30000 });
  await expect(sec).toContainText("まだ取り込んでいない");
});

test("期別成績の取得に失敗したら、失敗と再読み込みを出す", async ({ page }) => {
  await routePeriods(page, { fail: true });
  await page.goto("/grandprix");
  const sec = page.locator("section[aria-labelledby=gp-trend-h]");
  await expect(sec.locator(".inline-fetch-error")).toBeVisible({
    timeout: 30000,
  });
  await expect(sec.getByRole("button", { name: "再読み込み" })).toBeVisible();
});
