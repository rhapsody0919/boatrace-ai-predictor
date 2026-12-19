// レース詳細の出走前は、途中の広告を出走表の後・枠番別傾向の前に 300×250 で1つ置き（「広告」の札つき、上下の隣から 40px 以上）、
// 細いバナーは出さない。1800px 以上（右の列の広告が貼り付く）と結果の出たレースでは置かない（オーナー 2026-12-09。src/components/AdSlot.jsx の raceMidRect）
import { test, expect } from "../fixtures.js";

// 出走前のレース（DB に依らないよう Edge API と Supabase REST を差し替える。e2e/race-cancelled-ai.spec.js と同じ作り）
const DATE = "2026-09-22";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [1, 2].map((n) => ({
    raceId: `${DATE}-09-0${n}`,
    venueCode: 9,
    venue: "津",
    raceNumber: n,
    startTime: "23:50",
    cancellationStatus: null,
    entries,
    predictions: { unified: { topPick: 1, top3: [1, 2, 3], confidence: 50 } },
    exhibitionData: [],
    result: null,
  })),
};
const PRE_RACE = `/race/${DATE}-09-02`;
// 確定済みのレース（録画あり。e2e/layout/ad-mid-banner-layout.spec.js と同じ）
const FINISHED = "/race/2026-09-29-16-12";
const RACE_MID = "4454298940";
const RECT = `.ad-slot--mid ins.adsbygoogle[data-ad-slot="${RACE_MID}"]`;

async function openPreRace(page) {
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.goto(PRE_RACE);
  await expect(page.locator(".data-race-table")).toBeVisible({ timeout: 20000 });
}

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  test("出走前: 出走表の後に 300×250 を1つ、札つきで上下の隣から離して置き、細いバナーは出さない（ライト・ダーク）", async ({ page }) => {
    test.skip(page.viewportSize().width >= 1800, "1800px 以上は下の試験");
    await openPreRace(page);
    // 1024px 以上は 336×280 を2つ横に並べる（オーナー 2026-12-19）
    const wide = page.viewportSize().width >= 1024;
    await expect(page.locator(RECT)).toHaveCount(wide ? 2 : 1);
    await expect(page.locator(".ad-slot--banner")).toHaveCount(0);
    await expect(page.locator(".ad-slot--mid .ad-slot__label")).toHaveText("広告");
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      // 中身が後から読み込まれて伸びるので、枠と前後を同じ時点で測り、そろうまで待つ
      await expect
        .poll(() =>
          page.evaluate((sel) => {
            const all = [...document.querySelectorAll(sel)];
            const ins = all[0];
            const box = ins.closest(".ad-slot");
            const s = ins.getBoundingClientRect();
            const last = all[all.length - 1].getBoundingClientRect();
            const wide = window.innerWidth >= 1024;
            const b = box.getBoundingClientRect();
            const prev = box.previousElementSibling?.getBoundingClientRect();
            const next = box.nextElementSibling?.getBoundingClientRect();
            const table = document.querySelector(".data-race-table").getBoundingClientRect();
            return {
              w: s.width,
              h: s.height,
              afterTable: s.top >= table.bottom,
              gapAbove: !prev || b.top - prev.bottom >= 40,
              gapBelow: !next || next.top - b.bottom >= 40,
              inView: s.left >= 0 && last.right <= document.documentElement.clientWidth,
              // 2つ並べは横に並び、置き場の中身の幅に収まる
              pair: wide ? all.length === 2 && last.left >= s.right && Math.abs(last.top - s.top) < 1 && last.right - s.left <= box.getBoundingClientRect().width : all.length === 1,
            };
          }, RECT),
        )
        .toEqual({ w: wide ? 336 : 300, h: wide ? 280 : 250, afterTable: true, gapAbove: true, gapBelow: true, inView: true, pair: true });
    }
  });

  test("1800px 以上の出走前: 中央の列の途中には置かない（右の列の広告と1画面に2つ入れない）", async ({ page }) => {
    test.skip(page.viewportSize().width < 1800, "1800px 以上だけの並び");
    await openPreRace(page);
    await expect(page.locator(".ad-slot--mid")).toHaveCount(0);
    await expect(page.locator(".ad-slot--banner")).toHaveCount(0);
  });

  test("結果の出たレース: 300×250 は途中に置かず、途中は細いバナーだけ", async ({ page }) => {
    await page.goto(FINISHED);
    await expect(page.locator(".race-nav-card")).toBeVisible();
    await expect(page.locator(`.ad-slot--banner ins.adsbygoogle[data-ad-slot="${RACE_MID}"]`)).toHaveCount(page.viewportSize().width >= 1024 ? 2 : 1);
    // 基本情報のタブへ移って出走表が出ても、途中の 300×250 は足さない
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    await expect(page.locator(".data-race-table")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".ad-slot--mid")).toHaveCount(0);
  });
});

test("同意していない端末には出走前の途中の枠を描かない", async ({ page }) => {
  await openPreRace(page);
  await expect(page.locator(".ad-slot")).toHaveCount(0);
});
