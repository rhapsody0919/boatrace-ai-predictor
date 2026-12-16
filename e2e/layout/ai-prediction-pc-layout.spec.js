// PC（1200px 以上）の /ai-prediction が、本文を骨組みの幅（1088px 以上）で使い、カードの右に 300px 以上の空きを
// 残さず、13px 未満の字を使わない（2026-12-16 の実測: 列が 728px、1920px で左右に約 600px ずつ空いた）。
// 表の行は日で変わるので REST を差し替える（e2e/ai-prediction-alert-days.spec.js と同じ材料）。時計は JST 12:00 に固定する
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-12-10";
const YESTERDAY = "2026-12-09";
const NOW = new Date(`${TODAY}T03:00:00Z`); // JST 12:00
const rid = (date, venue, no) => `${date}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
// [日, 場, R, 締切, 5号艇の区分, 6号艇の区分]
const RACES = [
  [TODAY, 2, 1, "10:40", 2, null],
  [TODAY, 3, 5, "12:14", 1, 2],
  [TODAY, 5, 4, "12:41", 0, null],
  [TODAY, 6, 7, "13:08", null, 1],
  [YESTERDAY, 2, 1, "10:40", 2, null],
  [YESTERDAY, 3, 2, "11:20", 1, 0],
  [YESTERDAY, 4, 3, "12:00", null, 1],
];
const predsOf = (date) =>
  RACES.filter((r) => r[0] === date).map(([d, v, n, , a5, a6]) => ({
    race_id: rid(d, v, n),
    racer_ids: [1, 2, 3, 4, 5005, 5006],
    alert5_band: a5,
    alert6_band: a6,
  }));
const RACE_ROWS = RACES.map(([d, v, n, t]) => ({
  race_id: rid(d, v, n),
  venue_code: v,
  race_number: n,
  start_time: `${t}:00`,
  cancellation_status: null,
}));
const ENTRIES = RACES.flatMap(([d, v, n]) =>
  [5, 6].map((b) => ({ race_id: rid(d, v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "B1" })),
);
const RESULTS = [rid(TODAY, 2, 1), rid(YESTERDAY, 2, 1), rid(YESTERDAY, 3, 2), rid(YESTERDAY, 4, 3)].map((id) => ({
  race_id: id,
  rank1: 1, rank2: 5, rank3: 3, rank4: 2, rank5: 4, rank6: 6,
}));
const boats = (a5, h5, a6, h6) => ({
  5: { all_n: 400, all_top3: 150, alert_n: a5, alert_top3: h5 },
  6: { all_n: 400, all_top3: 120, alert_n: a6, alert_top3: h6 },
});
// 昨日の1件ずつ（alerts）と、公開後の実績の日ごとの表（boats）
const DAILY = [
  {
    race_date: "2026-12-08",
    boats: boats(8, 6, 8, 5),
    alerts: [],
  },
  {
    race_date: YESTERDAY,
    boats: boats(4, 3, 4, 2),
    alerts: [
      { race_id: rid(YESTERDAY, 2, 1), boat: 5, band: 2, pos: 2, excluded: false },
      { race_id: rid(YESTERDAY, 3, 2), boat: 5, band: 1, pos: 5, excluded: false },
      { race_id: rid(YESTERDAY, 3, 2), boat: 6, band: 0, pos: 1, excluded: false },
      { race_id: rid(YESTERDAY, 4, 3), boat: 6, band: 1, pos: 4, excluded: false },
    ],
  },
];

// 本番の30日分: 日別の表が30行になり、左の列（公開後の実績）だけ高くなる
const DAILY30 = [
  ...Array.from({ length: 29 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 8) - i * 86400000).toISOString().slice(0, 10);
    return { race_date: d, boats: boats(8, 6, 8, 5), alerts: [] };
  }).reverse(),
  DAILY[1],
];

async function serve(page, daily = DAILY) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: predsOf(route.request().url().includes(`eq.${YESTERDAY}`) ? YESTERDAY : TODAY) }),
  );
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: daily }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_results?*", (route) => route.fulfill({ json: RESULTS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
}

test("PC の /ai-prediction は本文を 1088px 以上で使い、カードの右に空きを残さず、13px 未満の字が無い", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200, viewportSkipReason("PC（1200px 以上）の並びを見る"));
  await serve(page);
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-yesterday-list")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("ai-pred-live-days")).toBeVisible({ timeout: 30000 });

  const main = await page.locator("main.ai-pred").evaluate((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return { x: r.x, w: r.width, inner: r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), padL: parseFloat(cs.paddingLeft) };
  });
  expect(main.w, "本文の幅は 1088px 以上").toBeGreaterThanOrEqual(1088);

  // カードの右の空き: 同じ高さに右隣のカードがあればそこまで、無ければ本文の右の端まで
  const cards = await page.locator(".ai-pred__card").evaluateAll((els) => {
    const rects = els.map((e) => ({ id: e.id || e.className, ...e.getBoundingClientRect().toJSON() }));
    return rects.map((c) => {
      const next = rects.filter((o) => o !== c && o.left >= c.right - 1 && o.top < c.bottom && o.bottom > c.top);
      return { id: c.id, right: c.right, nextLeft: next.length ? Math.min(...next.map((o) => o.left)) : null };
    });
  });
  expect(cards.length).toBeGreaterThan(5);
  const bodyRight = main.x + main.w;
  for (const c of cards) {
    expect((c.nextLeft ?? bodyRight) - c.right, `${c.id}: カードの右に 300px 以上の空きが無い`).toBeLessThan(300);
  }

  const small = await page.locator("main.ai-pred").evaluate((root) => {
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 13) out.push(`${el.className || el.tagName}: ${px}px`);
    }
    return [...new Set(out)];
  });
  expect(small, "13px 未満の字が無い").toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "横にはみ出さない").toBe(true);
});

// 日別の表が30行に伸びても、対の短い側の下に 300px 以上の空きを作らない（審査 P2、2026-12-16）
test("PC の /ai-prediction は日別の表が30行でも、対の下端まで読み進めると、短い側の下に 300px 以上の空きが出ない", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200, viewportSkipReason("PC（1200px 以上）の並びを見る"));
  await serve(page, DAILY30);
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-live-days")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("[data-testid=ai-pred-live-days] tbody tr")).toHaveCount(30);
  // 対の下端が画面の上から 600px の所に来るまで読み進めた状態で、左右の列の下端の差を測る（右の列は上に貼られて下端に降りる）
  const n = await page.locator(".ai-pred__pair").count();
  const gaps = [];
  for (let i = 0; i < n; i++) {
    const pair = page.locator(".ai-pred__pair").nth(i);
    await pair.evaluate((p) => window.scrollTo(0, p.getBoundingClientRect().bottom + window.scrollY - 600));
    gaps.push(
      await pair.evaluate((p) => {
        const kids = [...p.children].map((c) => c.getBoundingClientRect());
        const bottoms = kids.map((r) => r.bottom);
        return { heights: kids.map((r) => Math.round(r.height)), gap: Math.round(Math.max(...bottoms) - Math.min(...bottoms)) };
      }),
    );
  }
  expect(gaps.length).toBe(3);
  for (const g of gaps) expect(g.gap, `左右の列の下端の差 ${JSON.stringify(g)}`).toBeLessThan(300);
});
