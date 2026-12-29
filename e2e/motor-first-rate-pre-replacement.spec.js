import { test, expect, fetchRecorded } from "./fixtures.js";

/**
 * モータ情報の一覧の会場サイトの値（1着率・優出数・優勝数）: 「N走中」が使用開始日〜レースの日に走れる数（暦日 ×2）を超える艇の行は「—」にし、「入れ替え前を含む」の印は出さない（オーナー方針「入れ替え後のデータだけを出す」2026-12-03。旧: 超える艇に印を付けて値を出していた）。
 * 児島 2026-09-30 7R（録画）。本番の児島 8/6〜9/30 は56日×2＝112走が上限（純関数の試験は verify-motor-first-rate-pre-replacement.js）。ここでは録画の範囲で描画が成り立つよう使用開始日をレースの日（9/30）にし、1日×2＝2走が上限。
 */
const KOJIMA_7R = "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";

test.describe.configure({ timeout: 150000 });

test("児島 9/30 7R: 使用開始日から走れる数（2走）を超える艇は 1着率・優出数・優勝数が「—」になり、1着率には理由の札が付く（印は出ない）", async ({ page }) => {
  await page.route(/\/rest\/v1\/venue_motor_start_dates\?/, (route) =>
    route.fulfill({ json: [{ start_date: "2026-09-30" }] }),
  );
  // 取得は会場×日付の全行（約60行。欠けた機だけ1機）。艇ごとに違う走数を、出走表の艇の順のモーター番号で行に引き当てる
  // 上限は2走。上限ちょうど（2）・上限＋1（3）・ずっと多い（215・20）・少ない（1）を含める
  const counts = [2, 3, 215, 1, 2, 20];
  const countOf = new Map();
  await page.route("**/rest/v1/race_entries*", async (route) => {
    const url = route.request().url();
    // モータ情報の一覧（getRaceMotorBreakdown）の出走表の取得だけを見る
    if (!url.includes("motor_3rate") || !url.includes("2026-09-30-16-07")) return route.fallback();
    const response = await fetchRecorded(route);
    const entries = await response.json();
    [...entries]
      .sort((a, b) => a.boat_number - b.boat_number)
      .forEach((e, i) => countOf.set(String(e.motor_number), counts[i % counts.length]));
    await route.fulfill(response.fulfillOptions());
  });
  await page.route("**/rest/v1/venue_motor_stats*", async (route) => {
    const response = await fetchRecorded(route);
    const body = await response.json();
    const rows = Array.isArray(body) ? body : body ? [body] : [];
    for (const row of rows) {
      const count = countOf.get(String(row.motor_number));
      if (row.race_count === undefined || count === undefined) continue;
      row.race_count = count;
      row.first_place_count = 1;
      // 超える艇ほど優出が多い値にして、「—」の艇が金枠（最大）を取らないかを見る
      row.final_count = count > 2 ? 5 : 1;
      row.championship_count = 1;
    }
    const headers = { ...response.headers() };
    delete headers["content-length"];
    delete headers["content-encoding"];
    await route.fulfill({ status: response.status(), headers, json: body });
  });
  await page.goto(KOJIMA_7R);
  const rows = page.locator(".motor-ranking-table tbody tr");
  await expect(rows).toHaveCount(6, { timeout: 90000 });
  // 見出しと行は同じ時点で読む。会場内順位の列は後から届いて1着率の左に足されるので、
  // 別々に読むと列の番号がずれて、隣の列の値を読む
  const { iRate, iFinal, iChamp, cells } = await page.locator(".motor-ranking-table").first().evaluate((table) => {
    const heads = [...table.querySelectorAll("thead th")].map((h) => h.textContent);
    const col = (prefix) => heads.findIndex((h) => h.startsWith(prefix));
    const idx = { iRate: col("1着率"), iFinal: col("優出"), iChamp: col("優勝") };
    const cells = [...table.querySelectorAll("tbody tr")].map((tr) => {
      const tds = [...tr.querySelectorAll("td")];
      const text = (i) => (i < 0 ? null : tds[i].textContent.replace("\u200b", ""));
      return {
        motor: tr.querySelector(".motor-num")?.firstChild?.textContent?.trim() ?? null,
        rate: text(idx.iRate), final: text(idx.iFinal), champ: text(idx.iChamp),
        finalGold: idx.iFinal > -1 ? tds[idx.iFinal].classList.contains("motor-stat-rank1") : false,
        reason: tr.querySelector(".motor-rate1-dash-reason")?.textContent.replace("\u200b", "") ?? null,
        hasMark: tr.querySelector(".motor-rate1-pre") !== null || tr.textContent.includes("入れ替え前を含む"),
      };
    });
    return { ...idx, cells };
  });
  expect(iRate).toBeGreaterThan(-1);
  const runsOf = (c) => countOf.get(String(c.motor));
  const dashed = cells.filter((c) => runsOf(c) > 2);
  const shown = cells.filter((c) => runsOf(c) <= 2);
  // 超える艇（3・215・20 走）と超えない艇（1・2 走）の両方が、境目（2 と 3）を含めて同じ画面に出ている
  expect(dashed.length).toBeGreaterThanOrEqual(2);
  expect(shown.length).toBeGreaterThanOrEqual(2);
  for (const c of dashed) {
    expect(c.rate, `${c.motor}号機`).toBe("—交換直後");
    expect(c.reason).toBe("交換直後");
    if (iFinal > -1) { expect(c.final).toBe("—"); expect(c.finalGold).toBe(false); }
    if (iChamp > -1) expect(c.champ).toBe("—");
  }
  for (const c of shown) {
    expect(c.rate, `${c.motor}号機`).toMatch(/%.*走中/);
    expect(c.reason).toBeNull();
  }
  expect(cells.some((c) => c.hasMark)).toBe(false);
});

test("使用開始日が無い会場では「—」にも「入れ替え前を含む」にもしない", async ({ page }) => {
  await page.route(/\/rest\/v1\/venue_motor_start_dates\?/, (route) => route.fulfill({ json: [] }));
  await page.goto(KOJIMA_7R);
  await expect(page.locator(".motor-ranking-table tbody tr")).toHaveCount(6, { timeout: 90000 });
  await expect(page.locator(".motor-rate1-pre")).toHaveCount(0);
  await expect(page.locator(".motor-ranking-table td.rate", { hasText: /^—$/ })).toHaveCount(0);
});
