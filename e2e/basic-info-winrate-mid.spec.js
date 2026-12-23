import { test, expect } from "./fixtures.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

// 出走表の基本情報の「勝率の推移（公式の期ごと）」に、当サイトの集計の今期の途中を点線で足す（案B。#5505 の選手ページと同じ見え方）。
// 出走前のレース（レース日が今日以降で今期の中）だけに出し、過去のレースには出さない（その後の成績が混ざるため）。
// 録画の時計を動かして、2026-09-21 のレースを「明日」にする。期別成績・集計は録画に依らず作る（見本の値）
test.describe.configure({ timeout: 120_000 });

const RACE = "/race/2026-09-21-02-05";
const SHOT = process.env.SHOT_DIR;
const shotName = () => `race-winrate-mid-${process.env.SHOT_W ?? "default"}-${process.env.SHOT_SCHEME ?? "light"}`;

async function routeStats(page, { dropLatest = false } = {}) {
  const ps = periodsEndedBefore("2026-09-21", 6).filter((_, i) => !(dropLatest && i === 0));
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1")) return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "").split(",").map(Number);
    const rows = ids.flatMap((id, n) =>
      ps.map((p, k) => ({
        racer_id: id, period_year: p.periodYear, period_no: p.periodNo, calc_from: p.calcFrom, calc_to: p.calcTo,
        win_rate: 4 + n * 0.5 + k * 0.1, top2_rate: 40, avg_st: 0.18, starts: 100, finals: 1, wins: 0, grade: "A2",
      })),
    );
    return route.fulfill({ json: rows });
  });
  const termRequests = [];
  await page.route("**/rest/v1/racer_term_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    termRequests.push(url);
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "").split(",").map(Number);
    return route.fulfill({
      json: ids.map((id, n) => ({
        racer_id: id, race_grade: "ippan", is_final: false,
        p1: 1 + n, p2: 2, p3: 2, p4: 2, p5: 2, p6: 2, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0,
      })),
    });
  });
  return termRequests;
}

const openWinRate = async (page) => {
  if (process.env.SHOT_W) await page.setViewportSize({ width: Number(process.env.SHOT_W), height: 900 });
  if (process.env.SHOT_SCHEME) await page.emulateMedia({ colorScheme: process.env.SHOT_SCHEME });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".race-basic-info-tab .tl-frame")).toHaveAttribute("aria-label", "勝率の推移（公式の期ごと）", { timeout: 60000 });
};

test("出走前のレースは、今期の途中を点線で足し、6艇を1本で取り、押した枠に当サイト集計と出す", async ({ page }) => {
  await page.context().clock.setFixedTime(new Date("2026-09-20T03:00:00Z"));
  const termRequests = await routeStats(page);
  await openWinRate(page);
  const tab = page.locator(".race-basic-info-tab");
  await expect(tab.getByTestId("rwm-mid").first()).toBeAttached({ timeout: 30000 });
  // 6艇分を1本（今期の1期だけ）で取る
  expect(termRequests).toHaveLength(1);
  expect(termRequests[0]).toContain("term_start=eq.2026-05-01");
  // 開き直しても出る（集計は localStorage に JSON で保存されるので、Map のままだと開き直した後に壊れる。CI で見つけた）
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.reload();
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(tab.getByTestId("rwm-mid").first()).toBeAttached({ timeout: 30000 });
  expect(pageErrors).toEqual([]);
  // 点線の説明は注に足さず（1行のまま）、「?」の中に入れる
  await expect(tab.locator(".trc-note")).not.toContainText("点線は当サイトの記録から集計した値");
  await tab.locator(".trc-note .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("点線は当サイトの記録から集計した値で、公式の値ではありません");
  await page.keyboard.press("Escape");
  await tab.locator(".tl-frame").focus();
  await page.keyboard.press("End");
  await expect(tab.locator(".tl-pick-label")).toContainText("（当サイト集計）");
  await expect(tab.locator(".tl-pick-values li").first()).toHaveText(/^\d\d\.\d{2}$|^\d\d?\.\d{2}$/);
  if (SHOT) await tab.locator(".trc-wrap").first().screenshot({ path: `${SHOT}/after-${shotName()}.png` });
});

test("公式が直前の半年を取り込む前は、その半年と今期を点線で足す（取得は2本）", async ({ page }) => {
  await page.context().clock.setFixedTime(new Date("2026-09-20T03:00:00Z"));
  const termRequests = await routeStats(page, { dropLatest: true });
  await openWinRate(page);
  const tab = page.locator(".race-basic-info-tab");
  await expect(tab.getByTestId("rwm-mid").first()).toBeAttached({ timeout: 30000 });
  expect(termRequests).toHaveLength(2);
  expect(termRequests.map((u) => u.match(/term_start=eq\.([\d-]+)/)[1]).sort()).toEqual(["2025-11-01", "2026-05-01"]);
});

test("過去のレースには出さず、集計も取りにいかない（その後の成績が混ざるため）", async ({ page }) => {
  // 録画の時計（2026-12-05）では 2026-09-21 のレースは過去
  const termRequests = await routeStats(page);
  await openWinRate(page);
  await expect(page.locator(".race-basic-info-tab").getByTestId("rwm-mid")).toHaveCount(0);
  expect(termRequests).toHaveLength(0);
  if (SHOT) await page.locator(".race-basic-info-tab .trc-wrap").first().screenshot({ path: `${SHOT}/before-${shotName()}.png` });
});
