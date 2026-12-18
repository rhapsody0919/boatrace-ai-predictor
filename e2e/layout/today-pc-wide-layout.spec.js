// /today の PC の外枠。1280px 以上は max-width: min(max(1200px, 画面−240px), 1816px)（1200〜1279px は今の 1100px のまま）（/my と同じ式、下限だけ /today の今の幅）。
// 1440px は今のまま（1200）、1920px は 1680px。左右に 120px 残すのは、右下に固定の「ご意見」ボタンが本文の右端に重ならないため（取りまとめの判断 12/18）。
// 部品ごとの上限: 注目レースの文は 40em（数字の面と2列）、イン崩れの一覧は 1列 480px（余りは会場の表へ）。1200px 未満は今のまま
import { test, expect } from "../fixtures.js";
import { gotoAndSettle, serveFixedDigest } from "./helpers.js";

test.describe.configure({ timeout: 120_000 });

// 幅は spec の中で決めるので、layout の組のうち1つだけで回す（組ごとの viewport は使わない）。
// 第1引数は fixtures の分割代入でないと Playwright が読み込みで落ちるので、引数なしで test.info() を使う
test.beforeEach(() => {
  test.skip(test.info().project.name !== "layout-desktop", "幅は spec の中で決める。layout-desktop の1組だけで見る");
});

async function openToday(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await serveFixedDigest(page);
  await gotoAndSettle(page, "/today");
  await expect(page.locator(".morning-digest")).toBeVisible();
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const { width, frame } of [
  { width: 1200, frame: 1100 }, // 1280px 未満は今のまま（画面いっぱいにして「ご意見」ボタンが重なるのを避ける）
  { width: 1279, frame: 1100 },
  { width: 1280, frame: 1200 },
  { width: 1440, frame: 1200 },
  { width: 1920, frame: 1680 },
]) {
  test(`/today PC: ${width}px の外枠は ${frame}px で横にはみ出さない`, async ({ page }) => {
    await openToday(page, width);
    const w = await page.locator(".morning-digest").evaluate((e) => e.getBoundingClientRect().width);
    expect(Math.abs(w - frame), `外枠の幅 ${w}`).toBeLessThanOrEqual(2);
    expect(await overflow(page), "ページの横スクロール").toBeLessThanOrEqual(0);
  });
}

test("/today PC: 1920px の注目レースは数字の面と文の2列で、文は 40em まで", async ({ page }) => {
  await openToday(page, 1920);
  const m = await page.evaluate(() => {
    const stats = document.querySelector(".featured-race__stats").getBoundingClientRect();
    const reasonEl = document.querySelector(".featured-race__reason");
    const reason = reasonEl.getBoundingClientRect();
    const px = parseFloat(getComputedStyle(reasonEl).fontSize);
    return { statsRight: stats.right, reasonLeft: reason.left, reasonW: reason.width, maxW: 40 * px, reasonTop: reason.top, statsTop: stats.top };
  });
  expect(m.reasonLeft, "文は数字の面の右").toBeGreaterThanOrEqual(m.statsRight);
  expect(m.reasonW, "文の幅は 40em 以内").toBeLessThanOrEqual(m.maxW + 2);
  const wide = await page.evaluate(() => ({
    stats: document.querySelector(".featured-race__stats").getBoundingClientRect().width,
    cta: document.querySelector(".featured-race__cta").getBoundingClientRect().width,
    notes: [...document.querySelectorAll(".morning-digest__notes-list dd, .digest-section__description")].map((e) => ({ w: e.getBoundingClientRect().width, max: 40 * parseFloat(getComputedStyle(e).fontSize) })),
  }));
  expect(wide.stats, "数字の面は 560px で止める").toBeLessThanOrEqual(562);
  expect(wide.cta, "ボタンは横一本にしない").toBeLessThan(700);
  for (const n of wide.notes) expect(n.w, "説明文・見方の文は 40em 以内").toBeLessThanOrEqual(n.max + 2);
});

const RACE = (venue, no, t, pct, level) => ({
  race_id: `2026-11-20-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  venue_code: venue, race_number: no, start_time: `${t}:00`, pct, n: 12000 + no, level, round: "other",
});
const RACES = [
  ...Array.from({ length: 12 }, (_, i) => RACE(1 + i, 1, `1${i % 10}:00`, 60, "high")),
  ...Array.from({ length: 8 }, (_, i) => RACE(13 + i, 12, `15:${10 + i}`, 30, "low")),
];

test("/today PC: 1920px のイン崩れの一覧は1列 480px で止め、余りは会場の表へ回す", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.route("**/rest/v1/morning_digest_days*", (route) =>
    route.fulfill({
      json: {
        digest_date: "2026-11-20", generated_at: "2026-11-20T00:00:00Z", window_days: 362, flying_data_complete: true, suppressed_venues: [],
        notes: { inCaution: { version: 1, through: "2026-11-19", basePct: 45, racesTotal: 20, counted: 20, races: RACES } },
      },
    }),
  );
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  await page.goto("/today?date=2026-11-20");
  await expect(page.locator(".today-caution-split__list > .digest-section")).toHaveCount(2, { timeout: 30000 });
  const m = await page.evaluate(() => {
    const w = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect().width);
    return { lists: w(".today-caution-split__list > .digest-section"), venues: w(".today-caution-split__venues") };
  });
  for (const lw of m.lists) expect(lw, "一覧の幅").toBeLessThanOrEqual(482);
  expect(m.venues[0], "会場の表は余りを受ける").toBeGreaterThan(480);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("/today PC: 1920px で「ご意見」ボタンが本文の a・button と重ならない", async ({ page }) => {
  await openToday(page, 1920);
  const fb = page.locator(".site-fb-btn");
  await expect(fb).toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; ; y += 400) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    const hits = await page.evaluate(() => {
      const b = document.querySelector(".site-fb-btn").getBoundingClientRect();
      return [...document.querySelectorAll("main a, main button")]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
        .map(({ el }) => `${el.tagName}.${el.className}`);
    });
    expect(hits, `scrollY=${y} でご意見ボタンと重なる要素`).toEqual([]);
    if (y >= height) break;
  }
});

test("/today: 375px は広げず、注目レースは今の縦並び", async ({ page }) => {
  await openToday(page, 375);
  const m = await page.evaluate(() => ({
    frame: document.querySelector(".morning-digest").getBoundingClientRect().width,
    body: getComputedStyle(document.querySelector(".featured-race__body")).display,
  }));
  expect(m.frame, "外枠は画面の幅").toBeLessThanOrEqual(375);
  expect(m.body, "注目レースは縦の flex のまま").toBe("flex");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
