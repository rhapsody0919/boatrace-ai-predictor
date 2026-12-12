// /my のレースボード「直近10走」部品（R1c）。録画の日（2026-12-05、時計 18:15 JST）の戸田 1R で、
// 6艇の行・古い→新しいの升・このレースより前の走だけ・升を押すと詳細の1行が出ることを見る。
// 選手の走の記録は録画に無いので作った記録で返す（basic-info-trend-tooltip.spec.js と同じ手）。記録には開くレースより後の走も入れる
import { test, expect } from "./fixtures.js";
import { answerRacerRunsFrom203 } from "./racer-scoped-stub.js";

const RACE = "2026-12-05-02-01";
const day = (n) => new Date(Date.UTC(2026, 10, 30) - n * 86400000).toISOString().slice(0, 10);
// 12走（11/19〜11/30、直近10走で最も古い2走が切れる）＋開くレースの後の走（12/6）
const runsFor = (racerId) =>
  [...Array.from({ length: 12 }, (_, i) => day(11 - i)), "2026-12-06"].map((date, i) => {
    const boat = 1 + ((racerId + i) % 6);
    const others = [1, 2, 3, 4, 5, 6].filter((b) => b !== boat);
    const finish = 1 + ((racerId + i) % 6);
    const ranks = [1, 2, 3, 4, 5, 6].map((r) => (r === finish ? boat : others.shift()));
    return {
      race_id: `${date}-02-0${1 + (i % 9)}`, boat_number: boat, grade: "A1", f_count: 0, race_date: date, venue_code: "02", race_grade: "一般",
      ranks, race_status: null, actual_courses: [1, 2, 3, 4, 5, 6], winning_technique: "逃げ", payout_win: 150, race_stage: "予選", race_title: "一般戦",
      wave_height: 2, series_day: 1, is_final_day: false, st_rows: [[boat, 0.15, false, false, null, boat]], exhibition_rows: [[boat, 6.8]],
    };
  });

test("6艇の直近10走を升で並べ、開くレースより前の走だけ。升を押すと詳細を出す", async ({ page }) => {
  // 直近10走は既定の4部品に無い（足す板は後の PR）ので、並びを保存して出す
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.recent10" }] }));
  });
  await page.route("**/rest/v1/rpc/get_racer_scoped_race_rows*", (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(runsFor(Number(body.p_racer_id))) });
  });
  await answerRacerRunsFrom203(page, (body) => runsFor(Number(body.p_racer_id)));
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
  const part = page.getByTestId("my-race-recent10");
  await expect(part.locator(".wrrs-row")).toHaveCount(6, { timeout: 20000 });
  const cells = part.locator(".wrrs-row[data-boat='1'] button.wrrs-cell");
  await expect(cells).toHaveCount(10, { timeout: 20000 });
  const ids = await cells.evaluateAll((els) => els.map((e) => e.dataset.raceId));
  expect(ids.every((id) => id < RACE)).toBe(true); // 12/6 の走は入らない
  expect([...ids].sort()).toEqual(ids); // 左が古い
  await cells.last().click();
  await expect(part.locator(".rrb-detail")).toBeVisible();
});
