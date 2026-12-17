// 固定の px で描いていた図が、箱の幅に追従し、字が画面の上で目安以上になる（2026-12-17）。
// 目安: スマホ・タブレット（1023px 以下）は 11px、PC（1024px 以上）は 13px。表の線の流用で、グラフ用の根拠は無い。
// 2026-12-16 の実測: 今節の着順は 300×140 固定で字 10px（PC は箱 958px に 300px のまま）、
// 枠番別回収率の推移は PC で 400px 止まり・スマホ 9.3px、追い風・向かい風の絵は 160×64 固定で字 9px。
// SVG の中の字は getScreenCTM の倍率を掛けて測る
import { test, expect, e2eTodayJST } from "../fixtures.js";
import { stubRacerRuns } from "../racer-runs-fixture.js";

const floorPx = (width) => (width >= 1024 ? 13 : 11);

/** svg の画面の上の字の最小、箱（親の中身）の幅に対する svg の幅、svg の外へはみ出した字 */
const measure = (loc) =>
  loc.evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const parent = svg.parentElement;
    const pcs = getComputedStyle(parent);
    const inner = parent.getBoundingClientRect().width - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight);
    let min = Infinity;
    let who = "";
    const cut = [];
    for (const t of svg.querySelectorAll("text")) {
      const b = t.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const m = t.getScreenCTM();
      const px = parseFloat(getComputedStyle(t).fontSize) * (m ? Math.hypot(m.a, m.b) : 1);
      const label = t.textContent.trim().slice(0, 12);
      if (px < min) {
        min = px;
        who = label;
      }
      if (b.left < box.left - 2 || b.right > box.right + 2 || b.top < box.top - 2 || b.bottom > box.bottom + 2) cut.push(label);
    }
    return { svg: Math.round(box.width), inner: Math.round(inner), min: Math.round(min * 10) / 10, who, cut };
  });

const expectReadable = async (page, loc, label, { follow }) => {
  await expect(loc).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(600);
  const m = await measure(loc);
  const floor = floorPx(page.viewportSize().width);
  expect(m.min, `${label}（図 ${m.svg}px・箱 ${m.inner}px）の最小の字 ${m.who}`).toBeGreaterThanOrEqual(floor - 0.05);
  expect(m.cut, `${label}: 図の外へはみ出す字`).toEqual([]);
  expect(m.svg, `${label}: 図が箱に収まる`).toBeLessThanOrEqual(m.inner + 1);
  if (follow) expect(m.svg, `${label}: 図が箱の幅に追従する`).toBeGreaterThanOrEqual(m.inner - 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横あふれ`).toBeLessThanOrEqual(1);
};

// 今節の着順は走の履歴が要る。CI の録画の 4320 には今節の走が無いので、e2e/racer-meet-finish-line.spec.js と同じ差し替えで出す
const TODAY_QUERY = /\/rest\/v1\/race_entries\?.*race_id=like\./;
const daysAgo = (today, n) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

async function openRacerWithMeet(page, history) {
  const today = e2eTodayJST();
  const DONE = `${today}-12-03`;
  const NEXT = `${today}-12-09`;
  // 今日の走（racer-today-runs.spec.js と同じ差し替え。3R は済み、9R はこれから）
  await page.route(TODAY_QUERY, (route) =>
    route.fulfill({ json: [{ race_id: DONE, boat_number: 2 }, { race_id: NEXT, boat_number: 4 }] }),
  );
  const rows = {
    races: [{ race_id: DONE, start_time: "11:05:00" }, { race_id: NEXT, start_time: "16:42:00" }],
    race_results: [{ race_id: DONE, rank1: 1, rank2: 2, rank3: 3, rank4: 4, race_status: "normal", refund_boats: [] }],
    race_conditions: [{ race_id: DONE, series_day: 4 }, { race_id: NEXT, series_day: 4 }],
  };
  for (const [table, json] of Object.entries(rows)) {
    await page.route(`**/rest/v1/${table}?*`, (route) =>
      route.request().url().includes(DONE) ? route.fulfill({ json }) : route.fallback(),
    );
  }
  await page.route("**/rest/v1/racer_period_stats?*", (route) => route.fulfill({ json: [] }));
  // 選手の走（racer-today-runs.spec.js の stubRaceHistory と同じ。古い表の読みと facts の RPC の両方に答える）
  const runs = history(today);
  const hit = (url) => runs.some((r) => url.includes(r.id));
  await page.route("**/rest/v1/race_entries?*", (route) => {
    const url = route.request().url();
    if (url.includes("select=race_id%2Cboat_number") && !url.includes("like.")) {
      return route.fulfill({ json: runs.map((r) => ({ race_id: r.id, boat_number: 4 })) });
    }
    return route.fallback();
  });
  const tables = {
    races: (r) => ({ race_id: r.id, venue_code: 12, race_grade: "一般" }),
    race_results: (r) => ({
      race_id: r.id, ...Object.fromEntries(r.order.map((b, i) => [`rank${i + 1}`, b])),
      winning_technique: "逃げ", payout_win: 200, payout_place_1: 110, payout_place_2: 150, race_status: null,
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((b) => [`actual_course_${b}`, b])),
    }),
    exhibition_data: (r) => ({ race_id: r.id, boat_number: 4, exhibition_time: 6.8 }),
    race_conditions: (r) => ({ race_id: r.id, race_stage: null, race_title: "一般", weather: "晴", wind_speed: 1, wave_height: 1 }),
    race_start_timings: (r) => ({ race_id: r.id, boat_number: 4, start_timing: 0.15, is_flying: r.mark === "F", finish_mark: r.mark ?? null, entry_course: 4 }),
  };
  for (const [table, row] of Object.entries(tables)) {
    await page.route(`**/rest/v1/${table}?*`, (route) =>
      hit(route.request().url()) ? route.fulfill({ json: runs.map(row) }) : route.fallback(),
    );
  }
  await stubRacerRuns(
    page,
    runs.map((r) => ({
      raceId: r.id, boat: 4, order: r.order, raceGrade: "一般", raceTitle: "一般", weather: "晴", windSpeed: 1,
      waveHeight: 1, technique: "逃げ", payoutWin: 200, payoutPlace1: 110, payoutPlace2: 150, exhibitionTime: 6.8,
      startTiming: 0.15, course: 4, finishMark: r.mark ?? null, isFlying: r.mark === "F",
    })),
  );
  // 選手ページは読み込みの終わり（load）が遅い外部の取得を待つので、DOM ができた時点で進む
  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
}

test.describe("レイアウト: 固定の px だった図の追従と字", () => {
  test("選手ページ: 今節の着順は箱の幅に追従する", async ({ page }) => {
    await openRacerWithMeet(page, (today) => [
      { id: `${daysAgo(today, 3)}-12-04`, order: [1, 2, 4, 3, 5, 6] },
      { id: `${daysAgo(today, 2)}-12-06`, order: [4, 1, 2, 3, 5, 6] },
      { id: `${daysAgo(today, 1)}-12-03`, order: [2, 4, 1, 3, 5, 6] },
      { id: `${today}-12-03`, order: [1, 4, 2, 3, 5, 6] },
    ]);
    await expectReadable(page, page.getByTestId("racer-meet-finish-line"), "今節の着順", { follow: true });
  });

  test("選手ページ: 枠番別回収率の推移は箱の幅に追従する", async ({ page }) => {
    await page.goto("/racer/4320", { waitUntil: "domcontentloaded" });
    const fold = page.locator("#racer-filtered details.racer-return-fold");
    await expect(fold).toHaveCount(1, { timeout: 30000 });
    await fold.locator("summary").click();
    await expectReadable(page, fold.locator(".rbr-chart"), "枠番別回収率の推移", { follow: true });
  });

  test("決まり手分析の天候: 追い風・向かい風の絵は箱の幅に追従し（最大 240px）、字が 11px 以上", async ({ page }) => {
    await page.goto("/winning-technique?tab=weather", { waitUntil: "domcontentloaded" });
    const svg = page.locator(".wie-diagram svg").first();
    await expectReadable(page, svg, "追い風・向かい風の絵", { follow: false });
    const m = await measure(svg);
    expect(m.svg, "箱が 240px 以上なら 240px まで広がる").toBeGreaterThanOrEqual(Math.min(m.inner, 240) - 2);
  });
});
