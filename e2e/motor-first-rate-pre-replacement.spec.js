import { test, expect, fetchRecorded } from "./fixtures.js";

/**
 * モータ情報の一覧の1着率: 「N走中」が使用開始日〜レースの日に走れる数（暦日 ×2）を超える艇の行にだけ「入れ替え前を含む」を出す。
 * 児島 2026-09-30 7R（録画）。本番の児島 8/6〜9/30 は56日×2＝112走が上限（純関数の試験は verify-motor-first-rate-pre-replacement.js）。ここでは録画の範囲で描画が成り立つよう使用開始日をレースの日（9/30）にし、1日×2＝2走が上限（#4094 のファン評価 P2、オーナー決定 2026-12-02）。
 */
const KOJIMA_7R = "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";

test.describe.configure({ timeout: 150000 });

test("児島 9/30 7R: 使用開始日から走れる数（2走）を超える艇だけに「入れ替え前を含む」が出る", async ({ page }) => {
  await page.route(/\/rest\/v1\/venue_motor_start_dates\?/, (route) =>
    route.fulfill({ json: [{ start_date: "2026-09-30" }] }),
  );
  // 取得は1艇ごと（.eq("motor_number", …).limit(1)）で応答は毎回1行。艇ごとに違う走数を、URL の motor_number で引き当てる
  // 上限は2走。上限ちょうど（2）・上限＋1（3）・ずっと多い（215・20）・少ない（1）を含める
  const counts = [2, 3, 215, 1, 2, 20];
  const countOf = new Map();
  await page.route("**/rest/v1/venue_motor_stats*", async (route) => {
    const motor = new URL(route.request().url()).searchParams.get("motor_number");
    if (!countOf.has(motor)) countOf.set(motor, counts[countOf.size % counts.length]);
    const response = await fetchRecorded(route);
    const body = await response.json();
    const rows = Array.isArray(body) ? body : body ? [body] : [];
    for (const row of rows) {
      if (row.race_count === undefined) continue;
      row.race_count = countOf.get(motor);
      row.first_place_count = 1;
    }
    const headers = { ...response.headers() };
    delete headers["content-length"];
    delete headers["content-encoding"];
    await route.fulfill({ status: response.status(), headers, json: body });
  });
  await page.goto(KOJIMA_7R);
  const rows = page.locator(".motor-ranking-table tbody tr");
  await expect(rows).toHaveCount(6, { timeout: 90000 });
  const cells = await rows.evaluateAll((trs) =>
    trs.map((tr) => {
      const n = tr.querySelector(".motor-rate1-n")?.textContent ?? null;
      const pre = tr.querySelector(".motor-rate1-pre")?.textContent.replace("​", "") ?? null;
      return { n, pre };
    }),
  );
  const shown = cells.filter((c) => c.n !== null);
  expect(shown.length).toBeGreaterThanOrEqual(5);
  const byRuns = new Map();
  for (const c of shown) {
    const runs = Number(c.n.replace(/[^\d]/g, ""));
    expect(c.pre, `${c.n}`).toBe(runs > 2 ? "入れ替え前を含む" : null);
    byRuns.set(runs, c.pre);
  }
  // 印のある艇・無い艇の両方が、境目（2 と 3）を含めて同じ画面に出ている
  expect(byRuns.has(2) && byRuns.has(1)).toBe(true);
  expect(byRuns.get(2)).toBeNull();
  expect(byRuns.get(3)).toBe("入れ替え前を含む");
  expect(byRuns.get(215)).toBe("入れ替え前を含む");
  expect(byRuns.get(1)).toBeNull();
});

test("使用開始日が無い会場では「入れ替え前を含む」を出さない", async ({ page }) => {
  await page.route(/\/rest\/v1\/venue_motor_start_dates\?/, (route) => route.fulfill({ json: [] }));
  await page.goto(KOJIMA_7R);
  await expect(page.locator(".motor-ranking-table tbody tr")).toHaveCount(6, { timeout: 90000 });
  await expect(page.locator(".motor-rate1-pre")).toHaveCount(0);
});
