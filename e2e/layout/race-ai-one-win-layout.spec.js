// AI予想タブの一番上（PC の 1200px 以上だけ）に、1号艇の1着の「AI の見込み」と「過去の実績」の割合を、母数と期間と断りを付けて並べる（B1、オーナー承認 12/14）。
// 過去の割合は注意度（1着を逃した割合）の 100 − pct で、同じ艇・同じ着にそろえる。スマホ（375px）は出さない。注意度が無いレースは片方だけを出さない
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const RACE_ID = "2026-09-22-09-01";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i, name: `テスト選手${i}`, grade: "B1", age: 30, winRate: 5.0, localWinRate: 5.0,
  motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35,
}));
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) => [1, 2, 3, 4, 5, 6].flatMap((j) =>
  (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))));
const W = [0.71, 0.05, 0.1, 0.11, 0.02, 0.01];
const TRI = ORDER.map(([i, j, k]) => W[i - 1] * (W[j - 1] / (1 - W[i - 1])) * (W[k - 1] / (1 - W[i - 1] - W[j - 1])));
const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
const ROW = {
  race_id: RACE_ID, racer_ids: [4001, 4002, 4003, 4004, 4005, 4006], p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b), p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, null, null, null], p_trifecta: TRI,
  alert5_band: null, alert6_band: null, model_version: "outer_alert_v2",
};
const IC = {
  pct: 43, n: 34842, nonWin: 14982, level: "mid", gapCents: 12, band: 0, round: "other",
  boat1WinRate: 5.0, topOtherBoat: 3, topOtherWinRate: 4.88, basePct: 45, absentBoats: [],
  lowSample: false, through: "2026-09-21", def: "gapband-r-v1",
};

const open = async (page, inCaution, width = 1440) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  const edgeData = {
    generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    races: [{ raceId: RACE_ID, venueCode: 9, venue: "津", raceNumber: 1, startTime: "10:50", raceGrade: "一般",
      raceStage: "予選", cancellationStatus: null, entries, predictions: null, inCaution, exhibitionData: [], result: null }],
  };
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? ROW : [ROW] });
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer=1`);
  await expect(page.getByTestId("oapc-finish")).toBeVisible({ timeout: 60000 });
};

test("1440px: 一番上に AI の見込みと過去の実績を、母数・期間・断りと並べる", async ({ page }) => {
  await open(page, IC);
  const one = page.getByTestId("oapc-one");
  await expect(one).toBeVisible();
  const v = one.locator(".oapc-one-v");
  await expect(v.nth(0)).toContainText("AI の見込み");
  await expect(v.nth(0).locator("b")).toHaveText("71%");
  // 注意度の 43%（1着を逃した）→ 1号艇の1着は 57%
  await expect(v.nth(1)).toContainText("過去の実績");
  await expect(v.nth(1).locator("b")).toHaveText("57%");
  await expect(v.nth(1)).toContainText("34,842件中");
  await expect(v.nth(1)).toContainText("2019/4/1〜2026/9/21");
  // 下の注意度（43%）と同じ母集団の裏だとつなぎ、全レース（100 − basePct 45）を添える。AI の値は朝の出走表（展示の前）と書く
  await expect(v.nth(1)).toContainText("1着を逃した 43%」の裏。全レースでは 55%");
  await expect(v.nth(0)).toContainText("展示の前");
  await expect(v.nth(0)).not.toContainText("直前");
  await expect(one).toContainText("条件が違うため一致しません");
  await expect(one).toContainText("結果を保証するものではありません");
  // 2行に積み、棒の左端と数字の右端がそろう（棒の長さで比べる）。着順の見込みのカードより上で、間は 16px。横にあふれない
  const bar = (i) => v.nth(i).locator(".oapc-vb").boundingBox();
  const num = (i) => v.nth(i).locator("b").boundingBox();
  const [a, b, ba, bb, na, nb, sec, fin] = await Promise.all([v.nth(0).boundingBox(), v.nth(1).boundingBox(), bar(0), bar(1), num(0), num(1),
    one.boundingBox(), page.getByTestId("oapc-finish").boundingBox()]);
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  expect(Math.abs(ba.x - bb.x)).toBeLessThan(1);
  expect(Math.abs(ba.width - bb.width)).toBeLessThan(1);
  expect(Math.abs(na.x + na.width - (nb.x + nb.width))).toBeLessThan(1);
  expect(Math.abs(fin.y - (sec.y + sec.height) - 16)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("準優勝戦・件数少なめは母数の文に出す", async ({ page }) => {
  await open(page, { ...IC, round: "junyu", n: 250, lowSample: true });
  const past = page.getByTestId("oapc-one").locator(".oapc-one-v").nth(1);
  await expect(past).toContainText("準優勝戦だけで、1号艇と、他の艇で一番高い勝率の差が今日と同じくらいの全国の過去レース");
  await expect(past).toContainText("250件中（件数少なめ）");
  // 全レースの割合は準優勝戦の基準にならないので出さず、注意度のカードと同じ注記にする
  await expect(past).not.toContainText("全レースでは");
  await expect(past).toContainText("勝率差が違っても割合があまり変わらない");
  // 件数少なめは数字を灰の字に
  await expect(past).toHaveClass(/low/);
});

test("注意度が無いレースは片方だけを出さない", async ({ page }) => {
  await open(page, null);
  await expect(page.getByTestId("oapc-one")).toHaveCount(0);
});

test("スマホ（375px）は今のまま出さない", async ({ page }) => {
  await open(page, IC, 375);
  await expect(page.getByTestId("oapc-one")).toBeHidden();
});

test("1200px（出走表の列がある一番狭い PC）でも札と数字が折れず、横にあふれない", async ({ page }) => {
  await open(page, IC, 1200);
  const v = page.getByTestId("oapc-one").locator(".oapc-one-v");
  await expect(v.nth(1).locator("b")).toHaveText("57%");
  for (const sel of [".oapc-one-k", "b"]) {
    const h = await v.nth(1).locator(sel).evaluate((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight || "0") || 1);
    expect(h).toBeLessThan(1.6);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
