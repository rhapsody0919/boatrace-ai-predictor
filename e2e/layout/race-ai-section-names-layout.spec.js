// AI予想タブの3つの節の見出しを問いの形と番号（①艇ごと ②1着・2着の組 ③3連単）にし、3連単は見込みの高い10通りを先に出す（オーナー 2026-12-15）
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
};

// 見込みの高い順（同じ値は辞書順）の上から10通り
const RANKED = ORDER.map((c, n) => ({ k: c.join("-"), p: TRI[n] })).sort((a, b) => b.p - a.p || a.k.localeCompare(b.k));
const TOP = RANKED.slice(0, 10);
const pct1 = (x) => (x < 0.0005 ? "0.1%未満" : `${(x * 100).toFixed(1)}%`);

test("見出しは問いの形（②③は「並び」）、何の見込みかを小さい字で見出しの最後の行に添える。艇の札と紛れる①②③は付けない", async ({ page }) => {
  await open(page);
  const h = (id) => page.getByTestId(id).locator("h3").first();
  await expect(h("oapc-finish")).toContainText("各艇は何着に入りそう？");
  await expect(h("oapc-finish").locator(".oapc-h3-sub")).toHaveText("艇ごとの着順の見込み");
  await expect(h("oapc-first-second")).toContainText("1着と2着の並び");
  await expect(h("oapc-first-second").locator(".oapc-h3-sub")).toHaveText("2連単の30通り。1着・2着の見込み");
  const all = page.locator(".oapc-card--all > h3");
  await expect(all).toContainText("1着・2着・3着の並び");
  await expect(all.locator(".oapc-h3-sub")).toHaveText("3連単の120通り");
  await expect(page.locator(".oapc-card h3")).not.toContainText(["①", "②", "③"]);
  // 補足は見出しの最後の行（問いの行より下）
  for (const id of ["oapc-finish", "oapc-first-second"]) {
    const [q, sub] = await Promise.all([h(id).evaluate((x) => x.firstChild.parentElement.getBoundingClientRect().top), h(id).locator(".oapc-h3-sub").boundingBox()]);
    expect(sub.y).toBeGreaterThan(q + 4);
  }
  // 見出しの字が横にあふれない
  const over = await page.locator(".oapc-card h3").evaluateAll((hs) => hs.filter((x) => x.scrollWidth > x.clientWidth + 1).length);
  expect(over).toBe(0);
});

test("3連単は見込みの高い10通りを畳まずに出し、10通りの和を添える。全120通りは畳んだまま", async ({ page }) => {
  await open(page);
  const top = page.getByTestId("oapc-top");
  await expect(top.locator("li")).toHaveCount(10);
  const got = await top.locator("li").evaluateAll((lis) => lis.map((li) => [li.querySelector(".n").textContent, li.querySelector(".c").textContent, li.querySelector("b").textContent]));
  expect(got).toEqual(TOP.map(({ k, p }, n) => [String(n + 1), k, pct1(p)]));
  const sum = TOP.reduce((s, { p }) => s + p, 0);
  await expect(top.locator(".oapc-lead")).toContainText(`この10通りのどれかになる見込みは合わせて ${Math.round(sum * 100)}%`);
  // 一番上の棒は端まで、下は値に比例して短い
  const w = await top.locator(".oapc-vb i").evaluateAll((is) => is.map((i) => i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width));
  expect(w[0]).toBeGreaterThan(0.99);
  expect(Math.abs(w[9] - TOP[9].p / TOP[0].p)).toBeLessThan(0.02);
  // 10通りは120通りの畳みより上。畳みは閉じたまま
  const [tb, ab] = await Promise.all([top.boundingBox(), page.locator(".oapc-all").boundingBox()]);
  expect(tb.y + tb.height).toBeLessThanOrEqual(ab.y + 1);
  expect(await page.locator(".oapc-all").evaluate((d) => d.open)).toBe(false);
  const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(doc).toBeLessThanOrEqual(0);
});

test("確定後、結果の組が10通りの中なら、その行に枠と「結果」の札", async ({ page }) => {
  await open(page, { finished: true, rank1: 1, rank2: 4, rank3: 3, raceStatus: "normal", refundBoats: [] });
  const res = page.getByTestId("oapc-top").locator("li.res");
  await expect(res).toHaveCount(1);
  await expect(res).toContainText("1-4-3");
  await expect(res.locator(".oapc-tag")).toHaveText("結果");
  // 札のある行も棒の長さの基準（棒の欄の幅）は他の行と同じ。結果の行（1位）の棒が2位より短く見えない
  const bw = await page.getByTestId("oapc-top").locator(".oapc-vb").evaluateAll((vs) => vs.map((v) => v.getBoundingClientRect().width));
  expect(Math.max(...bw) - Math.min(...bw)).toBeLessThan(1);
});

test("結果の組が10通りの外なら、10通りに印は付けない", async ({ page }) => {
  await open(page, { finished: true, rank1: 6, rank2: 5, rank3: 2, raceStatus: "normal", refundBoats: [] });
  await expect(page.getByTestId("oapc-top").locator("li.res, .oapc-tag")).toHaveCount(0);
  const lowFrom = [...TRI].sort((a, b) => b - a).findIndex((q) => q < 0.0005) + 1;
  await expect(page.getByTestId("oapc-top")).toContainText(`結果 6-5-2 はこの10通りの外（120通りの${lowFrom}位以下）`);
});
