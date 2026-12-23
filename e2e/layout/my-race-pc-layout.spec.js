// /my のレースボードの PC 表示（オーナー 2026-12-16「PC表示に最適化できていない。文字が小さい。グラフが横幅を使い切らない。カードの隙間」）。
// 1200px 以上で、(1) 今節の得点率の図が部品の本体の幅いっぱいに描かれる、(2) 部品は中身の高さで積む（行の高さをそろえて伸ばさない）、
// (3) 部品の題と札の字が共通の段（題16px 以上・札14px 以上）に乗る、(4) 本体が広い画面を使う（1440px で 1300px 以上）。
// 録画の日（2026-12-05）の住之江 12R。今節の取得だけを架空の3日分で差し替える（my-race-meet-score.spec.js と同じ作り）
import { test, expect } from "../fixtures.js";

const RACERS = [3898, 3514, 4214, 5091, 5221, 4161];
const DAYS = ["2026-12-02", "2026-12-03", "2026-12-04"];
const PRELIM_IDS = DAYS.flatMap((d) => ["01", "02"].map((r) => `${d}-12-${r}`));
const FINAL_ID = "2026-12-05-12-12";
const ALL_IDS = [...PRELIM_IDS, FINAL_ID];
const rotate = (k) => [1, 2, 3, 4, 5, 6].map((_, i) => ((i + k) % 6) + 1);

async function stubMeet(page) {
  const entries = ALL_IDS.flatMap((id) => RACERS.map((racer_id, i) => ({ race_id: id, boat_number: i + 1, racer_id, player_name: `選手${i + 1}`, motor_number: 10 + i })));
  const conditions = ALL_IDS.map((race_id) => ({
    race_id, race_stage: race_id === FINAL_ID ? "優勝戦" : "予選", is_final_day: race_id === FINAL_ID,
    series_day: DAYS.indexOf(race_id.slice(0, 10)) + 1 || 4, race_title: "架空の節",
  }));
  const results = PRELIM_IDS.map((race_id, k) => {
    const o = rotate(k);
    return { race_id, rank1: o[0], rank2: o[1], rank3: o[2], rank4: o[3], rank5: o[4], rank6: o[5] };
  });
  await page.route("**/rest/v1/race_entries*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: entries }) : route.fallback());
  await page.route("**/rest/v1/race_conditions*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: conditions }) : route.fallback());
  await page.route("**/rest/v1/race_results*", (route) => route.fulfill({ json: results }));
  for (const table of ["races", "motor_pretest_stats", "exhibition_data", "race_start_timings", "racer_series_points"]) {
    await page.route(`**/rest/v1/${table}?*`, (route) => route.fulfill({ json: [] }));
  }
}

test("/my のレースボード: PC で図が幅を使い切り、部品が中身の高さで積まれ、字が共通の段に乗る", async ({ page }) => {
  const width = page.viewportSize().width;
  test.skip(width < 1200, "PC（1200px 以上）の決まり。狭い幅は my-dashboard-layout.spec.js");
  await stubMeet(page);
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${FINAL_ID}`, { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part", { hasText: "今節の得点率と準優の目安" });
  await expect(part).toBeVisible({ timeout: 20000 });
  const svg = part.getByTestId("ta-series-trend");
  await expect(svg).toBeVisible({ timeout: 20000 });

  // (1) 図は本体の幅いっぱい（注記・右端の札の分の余白は図の中）
  const bodyW = await part.locator(".my-part__body").evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));
  const svgW = (await svg.boundingBox()).width;
  expect(svgW, "図の幅 / 本体の幅").toBeGreaterThanOrEqual(bodyW * 0.95);

  await expect(page.getByTestId("my-race-board")).toHaveClass(/my-dashboard__parts--packed/); // 積む指定が外れていない
  // (2) 部品は中身の高さで積む（オーナー 2026-12-23「部品ごとに中身の高さで積む形（案A）にしてよい」。12/16 の「同じ行の高さがそろう」を置き換え）。
  // 隣の背の高い部品に合わせて伸びない: 枠を align-self:start にした本来の高さと比べる（取っ手など絶対配置の子に左右されない）
  const stretched = await page.locator(".my-part").evaluateAll((els) => els.map((el) => {
    const h = el.getBoundingClientRect().height;
    const prev = el.style.alignSelf;
    el.style.alignSelf = "start"; // 本来の（中身の）高さ。伸びていれば h より低くなる
    const own = el.getBoundingClientRect().height;
    el.style.alignSelf = prev;
    return { card: el.dataset.card, h, own };
  }).filter((b) => b.h > b.own + 1));
  expect(stretched, "中身より高く伸びた部品").toEqual([]);
  // 部品が重ならない（usePackRows が行の数を書かないと、部品が1行ぶんの高さしか占めず重なる。1px の丸めは許す）
  const rects = await page.locator(".my-part").evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }));
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    const overlap = a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    expect(overlap, `部品 ${i} と ${j} が重なる`).toBe(false);
  }

  // (3) 字の段
  const px = (sel) => page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await px(".my-part__title h2"), "部品の題").toBeGreaterThanOrEqual(16);
  expect(await px(".my-race-head__mid"), "レースの札の字").toBeGreaterThanOrEqual(14);
  expect(await px(".my-dashboard__tab"), "タブの字").toBeGreaterThanOrEqual(14);

  // (4) 本体が広い画面を使う（1440px で 1300px 以上。余白の左右 16px は引く）
  const bodyBox = await page.locator(".my-dashboard").boundingBox();
  expect(bodyBox.width, "本体の幅").toBeGreaterThanOrEqual(Math.min(width - 32, 1440) - 2);
});

// 全幅（375〜1920px）で /my のレースタブが横にあふれない（図を幅いっぱいにしたので、狭い幅で箱をはみ出さないことを確かめる）
test("/my のレースボード: どの幅でも横スクロールが出ない", async ({ page }) => {
  await stubMeet(page);
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${FINAL_ID}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("ta-series-trend")).toBeVisible({ timeout: 20000 });
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  console.log(`scroll-check ${page.viewportSize().width}px: scrollWidth=${scrollWidth} clientWidth=${clientWidth}`);
  expect(scrollWidth, "横にあふれた幅").toBeLessThanOrEqual(clientWidth);
});
