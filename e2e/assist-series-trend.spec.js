// 思考アシストの深掘りの今節の平均着順点の下に、6艇の点を日ごとの線で並べる（R-205、オーナー 2026-11-30 モック承認）。
// 点は日の終わりの時点の累積（前日まで）。開いた艇の線を太く、準優の目安は今節タブと同じ値の点線（予選の後は引かない）
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";
import { seriesDailyRates } from "../src/pure/seriesDailyRates.js";

test.describe.configure({ timeout: 180_000 });

// 予選の1走（boat 号艇で finish 着。並びは finish 着に boat を置き、残りを埋める）
const run = (raceId, racerId, boat, finish) => {
  const order = [1, 2, 3, 4, 5, 6].filter((b) => b !== boat);
  order.splice(finish - 1, 0, boat);
  return {
    raceId,
    racerId,
    boatNumber: boat,
    raceStage: "予選",
    started: true,
    ...Object.fromEntries(order.map((b, i) => [`rank${i + 1}`, b])),
  };
};

test("純関数: 日の終わりの時点の累積の点を、表示日より前の日だけ古い順に並べる", () => {
  const board = {
    prelimEndRaceId: null,
    entries: [
      run("2026-10-02-18-01", 101, 1, 1), // 10点
      run("2026-10-02-18-07", 101, 3, 3), // 6点 → 1日目 8.00
      run("2026-10-03-18-04", 101, 2, 6), // 1点 → 2日目 17÷3
      run("2026-10-03-18-05", 102, 4, 2), // 102 は2日目から。1日目は null
      run("2026-10-04-18-02", 101, 1, 1), // 表示日（10/4）の走は入れない
    ],
  };
  const { days, byRacer } = seriesDailyRates(board, [101, 102, 103], "2026-10-04");
  expect(days).toEqual(["2026-10-02", "2026-10-03"]);
  expect(byRacer.get(101)[0]).toBe(8);
  expect(byRacer.get(101)[1]).toBeCloseTo(17 / 3, 10);
  expect(byRacer.get(102)).toEqual([null, 8]);
  expect(byRacer.get(103)).toEqual([null, null]);
});

test("純関数: 予選の後の日は並べない（得点率は予選の終わりで止まる）", () => {
  const board = {
    prelimEndRaceId: "2026-10-03-18-12",
    entries: [
      run("2026-10-02-18-01", 101, 1, 1),
      run("2026-10-03-18-04", 101, 2, 2),
      { ...run("2026-10-04-18-11", 101, 1, 1), raceStage: "準優勝戦" },
    ],
  };
  const { days, byRacer } = seriesDailyRates(board, [101], "2026-10-05");
  expect(days).toEqual(["2026-10-02", "2026-10-03"]);
  expect(byRacer.get(101)).toEqual([10, 9]);
});

test("深掘りに6艇の線を出し、開いた艇の線を太くする。準優勝戦の日は目安を引かない", async ({
  page,
}) => {
  await routeThinkingAssistV16(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: /^1号艇\s/ }).click();
  const chart = page.locator(".ta-deep").getByTestId("ta-series-trend");
  await expect(chart).toBeVisible({ timeout: 60000 });
  await expect(chart.locator("g[data-boat]")).toHaveCount(6);
  // 見出しは得点率（上の平均着順点は予選の配点だけで数えるので名前を分ける）。図は行の幅いっぱい
  const dd = page.locator(".ta-deep dd.ta-series-trend");
  await expect(dd).toContainText("6艇の今節の得点率（各日の終わりの時点、前日まで）");
  await expect(dd).toHaveCSS("grid-column-start", "1");
  // 右端に艇番の札と最後の値（小数2桁）を添える（推移の図の共通の札、TrendLegend.jsx の EndLegend）
  await expect(
    chart
      .locator(".tl-end", { has: page.locator(".tl-badge text", { hasText: /^1$/ }) })
      .locator(".tl-end-value", { hasText: /^\d+\.\d{2}$/ }),
  ).toHaveCount(1);
  // 注記は配点の違い（上の平均着順点との違い）を断る。目安の点線が無い日は、目安の文を出さない
  await expect(dd).toContainText("上の平均着順点は全ての走が予選の配点");
  await expect(dd).not.toContainText("点線は今節タブの準優の目安");
  // 1号艇（開いた艇）の線だけ太い
  const widths = await chart
    .locator("g[data-boat] polyline")
    .evaluateAll((els) =>
      els.map((e) => [e.parentElement.getAttribute("data-boat"), e.getAttribute("stroke-width")]),
    );
  for (const [boat, w] of widths) expect(w).toBe(boat === "1" ? "3" : "1.5");
  // 例のレース（徳山10R）は準優勝戦で、予選が締まっているので目安は引かない
  await expect(chart.getByTestId("ta-series-border")).toHaveCount(0);
  // 上がった・下がったの印は付けない
  await expect(chart).not.toContainText("▲");
  await expect(chart).not.toContainText("▼");
});
