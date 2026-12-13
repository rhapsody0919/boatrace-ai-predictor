// AI予想タブの着順の見込み: 1着・2着以内・3着以内を同じ大きさの数字の列で出し（ファン評価 12/13・visual-designer 12/14）、
// 四捨五入で0・100になる値は「0%」「100%」でなく「1%未満」「99%超」。列の見出しと数字の右端がそろい、どの幅でも同じ並びで、数字が枠からはみ出ない
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const RACE_ID = "2026-09-22-09-01";
// 2号艇は長い名前（375px で「…」に切れないことを見る、ファン評価 12/14）
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i, name: i === 2 ? "長谷川 雄一郎" : `テスト選手${i}`, grade: "B1", age: 30, winRate: 5.0, localWinRate: 5.0,
  motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  races: [{ raceId: RACE_ID, venueCode: 9, venue: "津", raceNumber: 1, startTime: "23:50", raceGrade: "一般",
    raceStage: "予選", cancellationStatus: null, entries, predictions: null, exhibitionData: [], result: null }],
};
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) => [1, 2, 3, 4, 5, 6].flatMap((j) =>
  (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))));
const rowOf = (W) => {
  const TRI = ORDER.map(([i, j, k]) => W[i - 1] * (W[j - 1] / (1 - W[i - 1])) * (W[k - 1] / (1 - W[i - 1] - W[j - 1])));
  const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
  return {
    race_id: RACE_ID, racer_ids: [4001, 4002, 4003, 4004, 4005, 4006], p_win: W,
    p_top2: sumBy((c, b) => c[0] === b || c[1] === b), p_top3: sumBy((c, b) => c.includes(b)),
    p_top3_rookie: [null, null, null, null, null, null], p_trifecta: TRI,
    alert5_band: null, alert6_band: null, model_version: "outer_alert_v2",
  };
};
// 6号艇の1着は 0.4%（四捨五入で0 → 「1%未満」）
const ROW = rowOf([0.71, 0.05, 0.1, 0.11, 0.026, 0.004]);

const open = async (page, row) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? row : [row] });
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish).toBeVisible({ timeout: 60000 });
  return finish;
};

test("着順の見込み: 3つの数字の列・見出しと右端がそろう・0.5%未満は「1%未満」", async ({ page }) => {
  const finish = await open(page, ROW);
  const head = finish.locator(".oapc-head > span");
  await expect(head).toHaveText(["", "1着", "2着以内", "3着以内"]);
  const rows = finish.locator(".oapc-row");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0).locator(".oapc-v > b")).toHaveText(["71%", "94%", "99%"]);
  // 6号艇の1着 0.4% は「0%」でなく「1%未満」。列ごとに一番大きい艇が太字（1号艇）
  await expect(rows.nth(5).locator(".oapc-v > b").first()).toHaveText("1%未満");
  await expect(rows.nth(0).locator(".oapc-v.best")).toHaveCount(3);

  // 列の見出しの右端と、各行の数字の右端がそろう（2px 以内）。数字は枠からはみ出ない
  const geo = await finish.evaluate((el) => {
    const right = (e) => e.getBoundingClientRect().right;
    const heads = [...el.querySelectorAll(".oapc-head > span")].slice(1).map((s) => {
      const r = document.createRange();
      r.selectNodeContents(s);
      return r.getBoundingClientRect().right;
    });
    const cols = [...el.querySelectorAll(".oapc-row")].map((row) => [...row.querySelectorAll(".oapc-v > b")].map(right));
    const over = [...el.querySelectorAll(".oapc-v > b")].filter((b) => b.scrollWidth > b.clientWidth + 1).length;
    const wide = [...el.querySelectorAll(".oapc-v")].filter((v) => v.getBoundingClientRect().width > 7.5 * parseFloat(getComputedStyle(v).fontSize) + 1).length;
    const cut = [...el.querySelectorAll('.oapc-nm [translate="no"]')].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent);
    return { heads, cols, over, cut, wide };
  });
  expect(geo.over).toBe(0);
  expect(geo.cut).toEqual([]);
  // 数字の列は 7.5em で止める（768px で列が広がり名前と数字が離れた、ファン評価 12/14）
  expect(geo.wide).toBe(0);
  for (const row of geo.cols) {
    row.forEach((r, k) => expect(Math.abs(r - geo.heads[k])).toBeLessThanOrEqual(2));
  }
});

test("着順の見込み: 99.5%以上は「100%」でなく「99%超」", async ({ page }) => {
  // 1号艇の1着 86%。3着以内は 99.5% を超える
  const row = rowOf([0.86, 0.04, 0.04, 0.04, 0.01, 0.01]);
  expect(row.p_top3[0]).toBeGreaterThanOrEqual(0.995);
  const finish = await open(page, row);
  const first = finish.locator(".oapc-row").nth(0).locator(".oapc-v > b");
  await expect(first.nth(0)).toHaveText("86%");
  await expect(first.nth(2)).toHaveText("99%超");
  await expect(finish.locator(".oapc-v > b", { hasText: /^100%$/ })).toHaveCount(0);
});
