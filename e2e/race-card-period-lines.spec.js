// レース一覧のミニ出走表を開くと、表の下に6艇の公式の期ごとの全国勝率の線（直近5期、左が古い）を出す。
// 記録の無い期は線を切る。取得に失敗したら「データなし」にせず失敗と再読み込みを出す
// （V-29・V-34、オーナー 2026-12-01 案B）
import { test, expect } from "./fixtures.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

test.describe.configure({ timeout: 180_000 });

const DATE = "2026-09-24";
const GRADES = ["B1", "A2", "A2", "A1", "A1"];

// 期 k（0 が一番古い）。1人目の選手（登録番号の一番小さい人）は期 k=1 を休み（行なし）にし、
// 最後の選手（登録番号の一番大きい人）は期別成績が1期も無い（新人）ことにする
async function routePeriods(page, { fail = false } = {}) {
  const ps = periodsEndedBefore(DATE, 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .map(Number)
      .sort((a, b) => a - b);
    const rows = ids.slice(0, -1).flatMap((id, n) =>
      ps
        .map((p, j) => ({ p, k: 4 - j }))
        .filter(({ k }) => !(n === 0 && k === 1))
        .map(({ p, k }) => ({
          racer_id: id,
          period_year: p.periodYear,
          period_no: p.periodNo,
          calc_from: p.calcFrom,
          calc_to: p.calcTo,
          win_rate: 4 + n * 0.5 + k * 0.2,
          top2_rate: 40,
          avg_st: 0.2 - k * 0.01,
          starts: 100,
          finals: 1,
          wins: 0,
          grade: GRADES[k],
        })),
    );
    return route.fulfill({ json: rows });
  });
}

async function openCard(page) {
  await page.goto(`/races/${DATE}/1`, { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").first();
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 60_000 });
  await card.locator(".rcdt-expand-btn").click();
  return card;
}

test("開くと6艇の期ごとの全国勝率の線を出し、記録の無い期で線を切る", async ({
  page,
}) => {
  await routePeriods(page);
  const card = await openCard(page);
  const box = card.locator(".rcpl");
  await expect(box.locator(".rcpl-title")).toHaveText(
    /^6艇の公式の期ごとの全国勝率（直近5期）/,
    { timeout: 60_000 },
  );
  await expect(box.locator(".rcpl-svg")).toHaveAttribute(
    "aria-label",
    "全国勝率",
  );
  await expect(box.locator("[data-boat]")).toHaveCount(5);
  // 期別成績の無い艇は消さず、艇番を書く
  await expect(box.locator(".rcpl-note")).toContainText(
    "号艇は公式の期別成績がまだ無い",
  );
  // 白（1号艇）と黒（2号艇）の線だけ灰の縁を敷く
  const halos = await box
    .locator("[data-boat]")
    .evaluateAll((els) =>
      els
        .filter((e) => e.querySelector(".rcpl-halo"))
        .map((e) => Number(e.getAttribute("data-boat"))),
    );
  expect(halos.every((b) => b <= 2)).toBe(true);
  await expect(box.locator("[data-period]")).toHaveCount(5);
  // 期の札は古い順（左が古い）
  const ps = periodsEndedBefore(DATE, 5).reverse();
  const periodOrder = await box
    .locator("[data-period]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-period")));
  expect(periodOrder).toEqual(ps.map((p) => p.calcFrom));

  // 休みの期のある選手は線が2本に切れ、点は4つ
  const counts = await box
    .locator("[data-boat]")
    .evaluateAll((els) =>
      els.map((e) => [
        e.querySelectorAll("polyline:not(.rcpl-halo)").length,
        e.querySelectorAll("circle").length,
      ]),
    );
  expect(counts.filter(([l, c]) => l === 2 && c === 4)).toHaveLength(1);
  expect(counts.filter(([l, c]) => l === 1 && c === 5)).toHaveLength(4);

  // 右端の札の一番上は、最新の期の勝率が一番高い艇（4 + 4×0.5 + 4×0.2）
  await expect(box.locator(".rcpl-end-value").first()).toHaveText("6.80");
  // 読み方は画面に出さず、見出しの「?」の吹き出しに出す（オーナー 2026-12-01）
  await expect(box.locator(".rcpl-note")).toHaveCount(1);
  await box.locator(".rcpl-title .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("左が古い");
});

test("期別成績の取得に失敗したら、失敗と再読み込みを出す", async ({ page }) => {
  await routePeriods(page, { fail: true });
  const card = await openCard(page);
  const failed = card.locator(".rcpl--failed");
  await expect(failed.getByRole("button", { name: "再読み込み" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(card.locator(".rcpl-svg")).toHaveCount(0);
});
