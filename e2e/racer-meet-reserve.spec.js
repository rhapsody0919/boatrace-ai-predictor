import { test, expect, e2eTodayJST, fetchRecorded } from "./fixtures.js";
import { excludedReasonKey } from "../src/pure/racerMeetStanding.js";

/**
 * 選手ページの「今節」の段: 最新の出走が今日の選手は、今日の走の読みを待たずに段の高さを取る。今日でない選手は空きを作らない。
 * 今日の走の読み（race_id=like.）を止めたまま、段の有無を見る
 */

test.use({ viewport: { width: 375, height: 812 } });

const dayBefore = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

for (const [name, date, count] of [
  ["最新の出走が今日なら、走の読みが届く前から段がある", () => e2eTodayJST(), 1],
  ["最新の出走が前の日なら、段を置かない", () => dayBefore(e2eTodayJST()), 0],
]) {
  test(name, async ({ page }) => {
    // 今日の走の読みは返さない
    await page.route(/\/rest\/v1\/race_entries\?.*race_id=like\./, () => {});
    // 最新の出走の1行（ページの基本の取得）
    await page.route(/\/rest\/v1\/race_entries\?select=grade(%2C|,)race_id/, (route) =>
      route.fulfill({ json: [{ grade: "A1", race_id: `${date()}-12-01`, win_rate: 7.5, local_win_rate: 7.1, global_2rate: 55, f_count: 0, motor_number: 14 }] }),
    );
    await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("racer-summary")).toBeVisible();
    await expect(page.locator('section[aria-label="今節"]')).toHaveCount(count);
    if (count) await expect(page.locator('section[aria-label="今節"]')).toContainText("今節の順位と着順を読み込み中…");
  });
}

test("着順の取り直しが0件で成功し、順位も無いときは、短い段にその事を出す", async ({ page }) => {
  const next = `${e2eTodayJST()}-12-09`;
  let historyFails = true;
  await page.route("**/rest/v1/**", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (/\/racer_profiles\?|\/racer_period_stats\?/.test(url)) return route.fallback();
    if (/\/race_entries\?.*race_id=like\./.test(url)) return route.fulfill({ json: [{ race_id: next, boat_number: 4 }] });
    // 走の履歴（着順の材料）は押すまで失敗し、取り直しは0件。ほかの読みも0件（節の得点は空）
    if (historyFails && /\/race_entries\?select=race_id,boat_number&racer_id=eq\./.test(url)) {
      return route.fulfill({ status: 500, json: { message: "stub" } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  const retry = meet.getByTestId("racer-meet-finishes").getByRole("button", { name: "再読み込み" });
  await expect(retry).toBeVisible();
  historyFails = false;
  await retry.click();
  await expect(meet).toContainText("今節の結果はまだありません");
  await expect(meet).toHaveCSS("min-height", "0px");
  // 着順の空の枠やボタンを残さない。実際の高さも題と1行の範囲
  await expect(meet.getByTestId("racer-meet-finishes")).toHaveCount(0);
  await expect(meet.getByRole("button")).toHaveCount(0);
  expect((await meet.boundingBox()).height).toBeLessThan(100);
});

test("今日の走の読みから失敗したら順位と着順の失敗を出し、再読み込みで全部を取り直す", async ({ page }) => {
  let fails = true;
  await page.route(/\/rest\/v1\/race_entries\?.*race_id=like\./, (route) =>
    fails ? route.fulfill({ status: 500, json: { message: "stub" } }) : route.fallback(),
  );
  await page.goto("/racer/4746", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("今節の順位と着順を読み込めませんでした。");
  fails = false;
  await meet.getByRole("button", { name: "再読み込み" }).click();
  await expect(meet.locator(".racer-meet-standing__rank")).toBeVisible();
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
});

test("順位の取り直しは順位の欄だけ。着順は残り、高さは変わらず、取れたら順位が出る", async ({ page }) => {
  let fails = true;
  let held = null;
  let release = () => {};
  await page.route(/\/rest\/v1\/motor_pretest_stats\?/, async (route) => {
    if (held) await held;
    if (fails) return route.fulfill({ status: 500, json: { message: "stub" } });
    return route.fallback();
  });
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });

  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("今節の順位を読み込めませんでした。");
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
  const before = (await meet.boundingBox()).height;

  held = new Promise((resolve) => {
    release = resolve;
  });
  await meet.getByRole("button", { name: "再読み込み" }).click();
  await expect(meet).toContainText("今節の順位を読み込み中…");
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
  expect((await meet.boundingBox()).height).toBeCloseTo(before, 0);

  fails = false;
  release();
  await expect(meet.locator(".racer-meet-standing__rank")).toBeVisible();
});

test("順位の対象外の理由は、出遅れを賞典除外に寄せ、知らない理由は訳のキーにしない", () => {
  expect(excludedReasonKey("lateStart")).toBe("awardExcluded");
  expect(excludedReasonKey("officialWithdrawn")).toBe("withdrawn");
  expect(excludedReasonKey("flying")).toBe("flying");
  expect(excludedReasonKey("somethingNew")).toBeNull();
});

test("出走表の窓が0件で順位が組めないときは、対象外と呼ばず「順位は出ていません」", async ({ page }) => {
  await page.route(/\/rest\/v1\/race_entries\?select=race_id(%2C|,)boat_number(%2C|,)racer_id/, (route) => route.fulfill({ json: [] }));
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
  await expect(meet).toContainText("今節の順位は出ていません");
  await expect(meet).not.toContainText("順位なし");
  await expect(meet).toHaveCSS("min-height", "0px");
});

test("今節に F を切った選手は、理由を添えた短い段と節のページへのリンク", async ({ page }) => {
  // 録画の出走表の窓から本人の走を1つ取り、その走の ST を F にする
  let own = null;
  await page.route(/\/rest\/v1\/race_entries\?select=race_id(%2C|,)boat_number(%2C|,)racer_id/, async (route) => {
    const response = await fetchRecorded(route);
    own = (await response.json()).find((r) => Number(r.racer_id) === 4444);
    await route.fulfill(response.fulfillOptions());
  });
  await page.route(/\/rest\/v1\/race_start_timings\?.*race_id=gte\./, async (route) => {
    const response = await fetchRecorded(route);
    const rows = (await response.json()).filter((r) => !(r.race_id === own.race_id && r.boat_number === own.boat_number));
    rows.push({ race_id: own.race_id, boat_number: own.boat_number, start_timing: -0.01, is_flying: true, finish_mark: "F" });
    await route.fulfill(response.fulfillOptions({ json: rows }));
  });
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("得点率の順位なし：賞典除外（今節F）");
  await expect(meet.getByRole("link", { name: "節のページ" })).toBeVisible();
  await expect(meet).toHaveCSS("min-height", "0px");
});

for (const [name, result, text] of [
  ["今日の走は終わったのに着順も順位もまだ無いときは「集計中」", { rank1: 1 }, "今日の結果は集計中"],
  ["今日の走が不成立だけなら「集計中」と呼ばない", { race_status: "no_race" }, "今節の結果はまだありません"],
]) test(name, async ({ page }) => {
  const next = `${e2eTodayJST()}-12-09`;
  await page.route("**/rest/v1/**", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (/\/racer_profiles\?|\/racer_period_stats\?/.test(url)) return route.fallback();
    if (/\/race_entries\?.*race_id=like\./.test(url)) return route.fulfill({ json: [{ race_id: next, boat_number: 4 }] });
    if (/\/race_results\?/.test(url) && url.includes(`in.(${next})`)) return route.fulfill({ json: [{ race_id: next, ...result }] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText(text);
});

test("節の初日で今日の走の結果がまだ無いときは、順位を取りに行かず短い段を出す", async ({ page }) => {
  const next = `${e2eTodayJST()}-12-09`;
  let standingReads = 0;
  page.on("request", (req) => {
    if (req.url().includes("/rest/v1/motor_pretest_stats")) standingReads += 1;
  });
  await page.route(/\/rest\/v1\/race_entries\?.*race_id=like\./, (route) => route.fulfill({ json: [{ race_id: next, boat_number: 4 }] }));
  await page.route(/\/rest\/v1\/(races|race_results|race_conditions)\?/, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!url.includes(`in.(${next})`)) return route.fallback();
    return route.fulfill({ json: url.includes("/race_conditions?") ? [{ race_id: next, series_day: 1 }] : [] });
  });

  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("今節の結果はまだありません");
  await expect(meet).toHaveCSS("min-height", "0px");
  await expect(page.getByTestId("racer-summary")).toBeVisible();
  expect(standingReads).toBe(0);
});
