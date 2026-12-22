// /today の PC の外枠。1280px 以上は max-width: min(max(1200px, 画面−240px), 1816px)（1200〜1279px は今の 1100px のまま）（/my と同じ式、下限だけ /today の今の幅）。
// 1440px は今のまま（1200）、1920px は 1680px。左右に 120px 残すのは、右下に固定の「ご意見」ボタンが本文の右端に重ならないため（取りまとめの判断 12/18）。
// 部品ごとの上限: 注目レースの文は 40em（数字の面と2列）、イン崩れの一覧は 1列 480px（余りは会場の表へ）。1200px 未満は今のまま
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { gotoAndSettle, serveFixedDigest } from "./helpers.js";

test.describe.configure({ timeout: 120_000 });

// 幅は spec の中で決めるので、layout の組のうち1つだけで回す（組ごとの viewport は使わない）。
// 第1引数は fixtures の分割代入でないと Playwright が読み込みで落ちるので、引数なしで test.info() を使う
test.beforeEach(() => {
  test.skip(test.info().project.name !== "layout-desktop", viewportSkipReason("幅は spec の中で決める。layout-desktop の1組だけで見る"));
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

// 会場が21（RACES は 1〜12 と 13〜20 で20会場）。1800px 以上は表を2枚に分け、右の欄の高さを一覧にそろえる
async function openCaution(page, width) {
  await page.setViewportSize({ width, height: 900 });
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
}

for (const width of [1899, 1900, 1920]) {
test(`/today PC: ${width}px の会場の表は右の欄からはみ出さない（1900px 以上は2枚、未満は1枚）`, async ({ page }) => {
  await openCaution(page, width);
  const edge = await page.evaluate(() => {
    const box = document.querySelector(".today-caution-split__venues").getBoundingClientRect().right;
    const frame = document.querySelector(".morning-digest").getBoundingClientRect().right;
    return { tables: [...document.querySelectorAll(".today-caution-venues")].map((t) => t.getBoundingClientRect().right), box, frame, count: document.querySelectorAll(".today-caution-venues").length };
  });
  expect(edge.count, "1900px 未満は1枚").toBe(width < 1900 ? 1 : 2);
  for (const r of edge.tables) expect(r, "表の右端は右の欄・外枠の内").toBeLessThanOrEqual(Math.min(edge.box, edge.frame) + 1);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (width >= 1900) {
    // 頭の札（「! 崩れやすい」等）が自分の列に収まる。はみ出すと隣の列に触れて「崩れやすい中くらい」と読める
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll(".today-caution-venues thead th")].flatMap((th) => {
        const b = th.firstElementChild;
        if (!b) return [];
        const c = th.getBoundingClientRect();
        const r = b.getBoundingClientRect();
        return r.left < c.left - 1 || r.right > c.right + 1 ? [`${th.textContent}: 札 ${Math.round(r.width)}px 列 ${Math.round(c.width)}px`] : [];
      }),
    );
    expect(clipped, "札が列からはみ出す").toEqual([]);
  }
});
}

test("/today PC: 1920px の会場の表は2枚に分け、行は全会場ぶん・計は最後の1枚だけ", async ({ page }) => {
  await openCaution(page, 1920);
  const m = await page.evaluate(() => {
    const tables = [...document.querySelectorAll(".today-caution-venues")];
    return {
      count: tables.length,
      rows: tables.map((t) => t.querySelectorAll("tbody tr").length),
      foots: tables.map((t) => t.querySelectorAll("tfoot tr").length),
      lefts: tables.map((t) => t.getBoundingClientRect().left),
      tops: tables.map((t) => t.getBoundingClientRect().top),
      venueBox: document.querySelector(".today-caution-split__venues").getBoundingClientRect().height,
      listBox: Math.max(...[...document.querySelectorAll(".today-caution-split__list > .digest-section")].map((e) => e.getBoundingClientRect().height)),
    };
  });
  expect(m.count, "表は2枚").toBe(2);
  expect(m.rows[0] + m.rows[1], "全会場が行になる").toBe(20);
  expect(m.foots, "計は2枚目だけ").toEqual([0, 1]);
  expect(m.lefts[1], "2枚は横に並ぶ").toBeGreaterThan(m.lefts[0]);
  expect(Math.abs(m.tops[0] - m.tops[1]), "2枚の上端がそろう").toBeLessThanOrEqual(2);
  // 1枚のときは一覧の約2倍だった（2026-12-18 の審査）。2枚なら見出し・説明・表の頭と計の行ぶん（約 1.3 倍）まで
  expect(m.venueBox, "右の欄の高さは一覧の 1.4 倍以内（1枚のときは約2倍）").toBeLessThanOrEqual(m.listBox * 1.4);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("/today PC: 1600px 以上は外枠・新人の行を 600px で止める（それ未満は 720px のまま）", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-10T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  const day = "2026-12-10";
  const rid = (v) => `${day}-${String(v).padStart(2, "0")}-01`;
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: [1, 2, 3].map((v) => ({ race_id: rid(v), racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: 0, alert6_band: null })) }),
  );
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [1, 2, 3, 4].map((v) => ({ race_id: rid(v), venue_code: v, race_number: 1, start_time: `13:${10 + v}:00`, cancellation_status: null })) }),
  );
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: [1, 2, 3].flatMap((v) => [5, 6].map((b) => ({ race_id: rid(v), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" }))) }),
  );
  await page.route("**/rest/v1/rookie_daily?*", (route) =>
    route.fulfill({ json: [{ racer_id: 5100, first_run_date: "2025-10-03", runs_before: 188, monthly_top3: [{ m: "2026-12", n: 12, top3: 3 }], race_ids: [rid(4)] }] }),
  );
  await page.route("**/rest/v1/outer_alert_daily?*", (route) =>
    route.fulfill({ json: [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }] }),
  );
  await gotoAndSettle(page, `/today?date=${day}`);
  await expect(page.locator(".outer-alert__list, .outer-rookie__list").first()).toBeVisible({ timeout: 30000 });
  const widths = await page.evaluate(() => [...document.querySelectorAll(".outer-alert__list, .outer-rookie__list")].map((e) => e.getBoundingClientRect().width));
  expect(widths.length, "外枠か新人の行が出ている").toBeGreaterThan(0);
  for (const w of widths) expect(w, "行の幅は 600px まで").toBeLessThanOrEqual(602);
  await page.setViewportSize({ width: 1599, height: 900 });
  const narrow = await page.evaluate(() => [...document.querySelectorAll(".outer-alert__list, .outer-rookie__list")].map((e) => getComputedStyle(e).maxWidth));
  expect(narrow, "1599px は 720px のまま").toEqual(narrow.map(() => "720px"));
});

test("/today PC: 1440px の会場の表は今のまま1枚", async ({ page }) => {
  await openCaution(page, 1440);
  await expect(page.locator(".today-caution-venues")).toHaveCount(1);
});

test("/today PC: 1920px はカードの段の列幅が節の枚数によらず同じ（3列にそろう）", async ({ page }) => {
  await openToday(page, 1920);
  const m = await page.evaluate(() =>
    [...document.querySelectorAll(".digest-grid")].map((g) => ({
      n: g.children.length,
      widths: [...g.children].map((c) => Math.round(c.getBoundingClientRect().width)),
    })),
  );
  expect(new Set(m.map((g) => g.n)).size, `枚数の違う節が2種類以上ある日で見る: ${JSON.stringify(m)}`).toBeGreaterThan(1);
  const all = new Set(m.flatMap((g) => g.widths).filter((w) => w > 0));
  const spread = Math.max(...all) - Math.min(...all);
  // 節ごとの内側の余白の差が数 px ある。1・2枚の節が 3列の幅（約 540px）でなく 830px になる回帰は、この差では見逃さない
  expect(spread, `カードの幅の差 ${JSON.stringify(m)}`).toBeLessThanOrEqual(10);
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
