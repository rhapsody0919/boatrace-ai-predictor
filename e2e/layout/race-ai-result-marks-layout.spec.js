// AI予想タブの確定後の印: 実際の着順（1-4-3）に、6×6 の角の三角・選んだ状態・3着の札・120通りの枠と太字の順位を、色でなく形と文字で出す（visual-designer 12/14）。
// 返還（F・L・欠）で欠けた艇があるレースは印も結論の行も出さない。印が枠からはみ出ない・横にあふれない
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
// 1-4-3 の見込みの順位（高い順）
const RANK = [...TRI].sort((a, b) => b - a).indexOf(TRI[ORDER.findIndex((c) => c.join("-") === "1-4-3")]) + 1;

const open = async (page, result) => {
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
};

test("確定後: 1-4-3 に表の三角・3着の札・120通りの枠と順位", async ({ page }) => {
  await open(page, { finished: true, rank1: 1, rank2: 4, rank3: 3, raceStatus: "normal", refundBoats: [] });
  await expect(page.getByTestId("oapc-result")).toContainText("結果 1-4-3");
  await expect(page.getByTestId("oapc-result")).toContainText(`120通りの${RANK}位`);

  // 6×6: 結果の組のマスは1つで、最初から選ばれている（3着のカードも 1-4 のとき）
  const fs = page.getByTestId("oapc-first-second");
  const res = fs.locator(".oapc-c.res");
  await expect(res).toHaveCount(1);
  await expect(res).toHaveAttribute("aria-label", /1着1号艇・2着4号艇 .*（結果の組）/);
  await expect(res).toHaveAttribute("aria-pressed", "true");
  // 選んだ枠は三角と重ならないよう外へ出す（枠の角の欠けに見えない、visual-designer 12/14）
  expect(await res.evaluate((e) => getComputedStyle(e).outlineOffset)).toBe("1px");
  const third = page.getByTestId("oapc-third");
  await expect(third.locator("p .oapc-tag")).toHaveText("結果");
  const tag3 = third.locator(".oapc-tag", { hasText: "3着" });
  await expect(tag3).toHaveCount(1);
  // 「3着」の札は 3号艇の行の中（数字と同じ高さ）に置く。別の行に落ちない
  const sameRow = await tag3.evaluate((t) => {
    const row = t.closest(".oapc-t").getBoundingClientRect();
    const r = t.getBoundingClientRect();
    return r.top >= row.top - 1 && r.bottom <= row.bottom + 1 && row.height < 40;
  });
  expect(sameRow).toBe(true);

  // 別の組を押すと3着のカードの印は消える（条件の違う組の中に印を出さない）。三角は残る
  await fs.getByRole("button", { name: /^1着1号艇・2着3号艇/ }).click();
  await expect(third.locator(".oapc-tag")).toHaveCount(0);
  await expect(res).toHaveCount(1);

  // 120通り: 畳んだままでも順位が分かる。開くと結果の行に枠と札、行が見える位置にある
  const all = page.locator(".oapc-all");
  await expect(all.locator("summary")).toContainText(`結果の組は${RANK}位`);
  await all.locator("summary").click();
  const li = all.locator("li.res");
  await expect(li).toHaveCount(1);
  await expect(li).toContainText("1-4-3");
  await expect(li).toContainText("結果");
  const geo = await all.evaluate((el) => {
    const ol = el.querySelector("ol").getBoundingClientRect();
    const r = el.querySelector("li.res").getBoundingClientRect();
    return {
      inBox: r.top >= ol.top - 1 && r.bottom <= ol.bottom + 1,
      over: [...el.querySelectorAll("li")].filter((x) => x.scrollWidth > x.clientWidth + 1).length,
      doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(geo.inBox).toBe(true);
  expect(geo.over).toBe(0);
  expect(geo.doc).toBe(0);
});

test("見込みが0.1%未満の組が結果なら、区別できない順位を言い切らず「N位以下」", async ({ page }) => {
  // 6-5-2 は 0.1%未満（同じ表示の組が並ぶ）
  const sorted = [...TRI].sort((a, b) => b - a);
  const lowFrom = sorted.findIndex((q) => q < 0.0005) + 1;
  expect(lowFrom).toBeGreaterThan(1);
  await open(page, { finished: true, rank1: 6, rank2: 5, rank3: 2, raceStatus: "normal", refundBoats: [] });
  await expect(page.getByTestId("oapc-result")).toContainText(`0.1%未満（120通りの${lowFrom}位以下）`);
  await expect(page.locator(".oapc-all summary")).toContainText(`結果の組は${lowFrom}位以下`);
  await expect(page.getByTestId("oapc-result")).not.toContainText("120位）");
});

test("返還で欠けた艇があるレースは印も結論の行も出さない", async ({ page }) => {
  await open(page, { finished: true, rank1: 1, rank2: 4, rank3: 3, raceStatus: "partial_refund", refundBoats: [3] });
  await expect(page.getByTestId("oapc-first-second")).toBeVisible();
  await expect(page.getByTestId("oapc-result")).toHaveCount(0);
  await expect(page.locator(".oapc-c.res, .oapc-tag, li.res")).toHaveCount(0);
  await expect(page.locator(".oapc-all summary")).not.toContainText("結果");
});
