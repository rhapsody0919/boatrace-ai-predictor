// 思考アシストの深掘りの全国勝率の下に、公式の期別成績の直近5期の勝率を左が古い順に1行で添える（R-202 案X、
// オーナー 2026-11-30）。取得に失敗したら「データなし」にせず、失敗と再読み込みを出す
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

test.describe.configure({ timeout: 180_000 });

// 期 k（0 が一番古い）の勝率。選手ごとに違う値にして、深掘りの艇の選手の行を引いていることも確かめる
const winOf = (id, k) => 4 + (id % 300) / 100 + k * 0.25;

// racer_period_stats を固定の応答に差し替える。limit=1 は「前期を取り込んだか」の問い合わせ
async function routePeriods(page, { fail = false } = {}) {
  const ps = periodsEndedBefore(THINKING_ASSIST_RACE.slice(0, 10), 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .map(Number);
    const rows = ids.flatMap((id) =>
      ps.map((p, j) => ({
        racer_id: id,
        period_year: p.periodYear,
        period_no: p.periodNo,
        calc_from: p.calcFrom,
        calc_to: p.calcTo,
        win_rate: winOf(id, 4 - j),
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

async function openDeep(page) {
  await routeThinkingAssistV16(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: /^1号艇\s/ }).click();
  const deep = page.locator(".ta-deep");
  await expect(deep).toBeVisible();
  return deep;
}

test("深掘りの全国勝率の下に直近5期の勝率を左が古い順に出す", async ({
  page,
}) => {
  await routePeriods(page);
  const deep = await openDeep(page);
  const href = await deep.locator(".ta-deep-head a").first().getAttribute("href");
  const id = Number(href.match(/(\d+)/)[1]);
  const values = [0, 1, 2, 3, 4].map((k) => winOf(id, k).toFixed(2));
  const line = deep
    .locator(".ta-kv dd")
    .first()
    .locator(".ta-note", { hasText: "直近5期" });
  await expect(line.locator("div")).toHaveText(
    ["直近5期（左が古い）", values.join("・")],
    { timeout: 30000 },
  );
  // 値だけを並べ、上がった・下がったの印は付けない
  await expect(line).not.toContainText("▲");
  await expect(line).not.toContainText("▼");
});

test("期別成績の取得に失敗したら、失敗と再読み込みを出す", async ({ page }) => {
  await routePeriods(page, { fail: true });
  const deep = await openDeep(page);
  const dd = deep.locator(".ta-kv dd").first();
  await expect(dd.locator(".inline-fetch-error")).toContainText(
    "直近の期の勝率を読み込めなかった",
    { timeout: 30000 },
  );
  await expect(dd.getByRole("button", { name: "再読み込み" })).toBeVisible();
});
