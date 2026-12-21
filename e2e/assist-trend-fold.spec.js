// 思考アシストの6艇比較の下の「6艇の推移を見る」（R-189・R-172、オーナー 2026-12-03「アシストに図で良い。
// ただしグラフは部品を再利用する想定」）。中は基本情報タブと同じ推移の図。推移の無い項目には畳みを出さない
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

test.describe.configure({ timeout: 180_000 });

// 期別成績は録画に依らず作る（6人とも直近5期の記録あり）
async function routePeriods(page) {
  const ps = periodsEndedBefore(THINKING_ASSIST_RACE.slice(0, 10), 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .map(Number);
    const rows = ids.flatMap((id, n) =>
      ps.map((p, k) => ({
        racer_id: id,
        period_year: p.periodYear,
        period_no: p.periodNo,
        calc_from: p.calcFrom,
        calc_to: p.calcTo,
        win_rate: 4 + n * 0.5 + k * 0.1,
        top2_rate: 40,
        avg_st: 0.15,
        starts: 100,
        finals: 1,
        wins: 0,
      })),
    );
    return route.fulfill({ json: rows });
  });
}

async function open(page) {
  await routeThinkingAssistV16(page);
  await routePeriods(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 30000,
  });
}

const fold = (page) => page.getByRole("button", { name: "6艇の推移を見る ›" });

test("全国勝率を6艇で比べると、畳みの中に基本情報タブと同じ勝率の段を出す", async ({
  page,
}) => {
  await open(page);
  // 図の前は畳んだまま（開くまで6人分を取らない）
  await expect(fold(page)).toHaveCount(0);
  await page
    .getByRole("button", { name: /^全国勝率 .*、6艇で比べる$/ })
    .first()
    .click();
  await expect(fold(page)).toBeVisible();
  await fold(page).click();
  // 何の指標の、どの区切りの推移かを題に書く（基本情報タブと同じ題）
  await expect(page.locator(".ta-fold .trc-title")).toHaveText(
    "勝率の推移（公式の期ごと）",
  );
  await expect(page.locator(".ta-fold .tl-frame")).toHaveAttribute(
    "aria-label",
    "勝率の推移（公式の期ごと）",
    { timeout: 30000 },
  );
  // 6艇の線（勝率の段）の右端の札
  await expect(page.locator(".ta-fold .tl-end-value")).toHaveCount(6);
});

test("展開のレーンは「直近30走」の平均ST のときだけ畳みを出す（このコースの30走は推移の図と条件が違う）", async ({
  page,
}) => {
  await open(page);
  await page
    .getByRole("tablist", { name: "見方" })
    .getByRole("tab", { name: "展開", exact: true })
    .click();
  const basis = page.getByRole("group", { name: "使う平均ST" });
  await expect(
    basis.getByRole("button", { name: "このコース" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(fold(page)).toHaveCount(0);
  await basis.getByRole("button", { name: "直近30走" }).click();
  await expect(fold(page)).toBeVisible();
});
