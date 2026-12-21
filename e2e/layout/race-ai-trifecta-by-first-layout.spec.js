// AI予想タブの3連単の120通りを、PC（6列の出る 1024px 以上）は1着の艇ごとの6列に並べる（B2、オーナー承認 12/14）。列の頭はその艇が1着の20通りの和、
// 列の中は高い順、左の数字は120通りの中の順位のまま。1023px 以下と読み上げの順（DOM）は高い順のまま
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
const open = async (page, result = null) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  const edgeData = {
    generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    races: [{ raceId: RACE_ID, venueCode: 9, venue: "津", raceNumber: 1, startTime: "10:50", raceGrade: "一般",
      raceStage: "予選", cancellationStatus: null, entries, predictions: null, exhibitionData: [], result }],
  };
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? ROW : [ROW] });
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer=1`);
  await expect(page.getByTestId("oapc-finish")).toBeVisible({ timeout: 60000 });
  await page.locator(".oapc-all summary").click();
  await expect(page.locator(".oapc-all li")).toHaveCount(120);
};

// 画面の各行: 組・左の順位・位置
const rows = (page) => page.locator(".oapc-all li").evaluateAll((lis) => lis.map((li) => {
  const r = li.getBoundingClientRect();
  return { combo: li.textContent.match(/\d-\d-\d/)[0], rank: Number(li.querySelector(".n").textContent), x: r.x, y: r.y };
}));

test("1024px 以上は1着の艇ごとの6列、列の頭に和、列の中は高い順", async ({ page }) => {
  await open(page);
  const width = page.viewportSize()?.width ?? 0;
  const list = await rows(page);
  // 読み上げの順（DOM）は高い順のまま
  expect(list.map((r) => r.rank)).toEqual([...Array(120)].map((_, i) => i + 1));
  const head = page.locator(".oapc-by1");
  if (width < 1024) {
    await expect(head).toBeHidden();
    return;
  }
  await expect(head).toBeVisible();
  const heads = await head.locator(":scope > span").evaluateAll((s) => s.map((e) => ({ x: e.getBoundingClientRect().x, t: e.textContent })));
  expect(heads).toHaveLength(6);
  for (const b of [1, 2, 3, 4, 5, 6]) {
    const col = list.filter((r) => r.combo.startsWith(`${b}-`));
    // 同じ列（左端がそろう）で、上から順位が進む
    expect(new Set(col.map((r) => Math.round(r.x))).size).toBe(1);
    const byY = [...col].sort((p, q) => p.y - q.y).map((r) => r.rank);
    expect(byY).toEqual([...byY].sort((p, q) => p - q));
    // 列は艇番の順に左から。列の頭は列の左端にそろい、その艇の1着の和
    expect(Math.abs(heads[b - 1].x - col[0].x)).toBeLessThanOrEqual(2);
    if (b > 1) expect(col[0].x).toBeGreaterThan(list.find((r) => r.combo.startsWith(`${b - 1}-`)).x);
    const sum = TRI.reduce((s, q, n) => s + (ORDER[n][0] === b ? q : 0), 0);
    // 着順の見込みの1着%と同じ書き方（整数、0.5%未満は「1%未満」・99.5%以上は「99%超」。wording-editor・ファン評価 12/14）
    expect(heads[b - 1].t).toContain(sum >= 0.995 ? "99%超" : sum < 0.005 ? "1%未満" : `${Math.round(sum * 100)}%`);
  }
  // 並びの説明は先に見える見出しに（下の注記だけだと番号が飛んで見える、visual-designer 12/14）
  await expect(page.locator(".oapc-all summary")).toContainText("列は1着の艇ごと");
  await expect(page.locator(".oapc-all .oapc-sum")).toContainText("20通りの見込みの和");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("1024px（6列の出る一番狭い幅）でも6列の行が隣の列に重ならない", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await open(page);
  const list = await rows(page);
  const over = await page.locator(".oapc-all li").evaluateAll((lis) => lis.filter((li) => li.scrollWidth > li.clientWidth + 1).length);
  expect(over).toBe(0);
  // 各列の右端は次の列の左端より左
  const right = await page.locator(".oapc-all li").evaluateAll((lis) => lis.map((li) => li.getBoundingClientRect().right));
  for (const b of [1, 2, 3, 4, 5]) {
    const colRight = Math.max(...list.map((r, i) => (r.combo.startsWith(`${b}-`) ? right[i] : 0)));
    const nextLeft = list.find((r) => r.combo.startsWith(`${b + 1}-`)).x;
    expect(colRight).toBeLessThanOrEqual(nextLeft);
  }
});

test("結果の組が「0.1%未満」なら、その行の順位も見出しと同じ「N〜」で言い切らない", async ({ page }) => {
  const lowFrom = [...TRI].sort((a, b) => b - a).findIndex((q) => q < 0.0005) + 1;
  await open(page, { finished: true, rank1: 6, rank2: 5, rank3: 2, raceStatus: "normal", refundBoats: [] });
  await expect(page.locator(".oapc-all summary")).toContainText(`結果の組は${lowFrom}位以下`);
  await expect(page.locator(".oapc-all li.res .n")).toHaveText(`${lowFrom}〜`);
  expect(await page.locator(".oapc-all li.res").evaluate((li) => li.scrollWidth <= li.clientWidth + 1)).toBe(true);
});
