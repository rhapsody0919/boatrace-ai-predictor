import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「今節のモーター」の推移の図（BOA-1744）。取得は録画に無いので作り物を返す（本番へ素通しさせない）。
 * 12機（31〜42号機）が 7〜9月に毎日1走し、着は号機の小さい順（31号機が最も強い）。今節は 10/5 から、今日は 10/6
 */
const DAY = "2026-10-06";
const V = 7;
const id = (d, r) => `${d}-0${V}-${String(r).padStart(2, "0")}`;
const dates = Array.from({ length: 92 }, (_, n) => new Date(Date.UTC(2026, 6, 1) + n * 864e5).toISOString().slice(0, 10));
// 1日2レース。12機を日ごとにずらして2組に分け（どの機も毎日1走、3か月で92走）、着は号機の小さい順（31号機が最も強い）
const lineup = (d, r) => {
  const n = dates.indexOf(d);
  return Array.from({ length: 6 }, (_, k) => 31 + ((n * 5 + (r - 1) * 6 + k) % 12));
};
const genRaces = dates.flatMap((d) => [1, 2].map((r) => ({ race_id: id(d, r), race_date: d })));
const rows = {
  entries: genRaces.flatMap(({ race_id, race_date }) => lineup(race_date, +race_id.slice(-2)).map((motor_number, b) => ({ race_id, boat_number: b + 1, motor_number }))),
  results: genRaces.map(({ race_id, race_date }) => {
    // 強さは号機の小さい順に、日と艇で決まるぶれを足す（線が実物のように上下する）
    const n = dates.indexOf(race_date);
    const score = (m, b) => m + ((n * 7 + b * 5 + m * 3) % 11);
    const order = lineup(race_date, +race_id.slice(-2)).map((m, b) => ({ m, boat: b + 1, s: score(m, b) })).sort((a, z) => a.s - z.s || a.m - z.m);
    const r = { race_id, race_status: null };
    order.forEach(({ boat }, k) => Object.assign(r, { [`rank${k + 1}`]: boat, [`actual_course_${boat}`]: boat }));
    return r;
  }),
  today: Array.from({ length: 12 }, (_, k) => ({
    race_id: id(DAY, k < 6 ? 1 : 2), boat_number: (k % 6) + 1, motor_number: 31 + k, racer_id: 7000 + k,
    player_name: `乗り手${k + 1}`, grade: "A2", motor_2rate: 40,
  })),
};

const handlers = {
  race_series: () => [{ venue_code: V, start_date: "2026-10-05", end_date: "2026-10-10", total_days: 6, class_code: "G3", kind: "g3", title: "推移杯", grade: "G3" }],
  venue_motor_stats: () => [],
  venue_motor_start_dates: () => [{ start_date: "2026-07-01" }],
  racer_profiles: () => [],
  motor_pretest_stats: (url) => (url.includes("select=race_date") ? [{ race_date: "2026-10-04" }] : rows.today.map(({ racer_id, motor_number }) => ({ racer_id, motor_number, motor_2rate: 40, pretest_time: 6.8 }))),
  races: (url) => (url.includes("race_date=gte.") ? genRaces : null),
  race_entries: (url) => (url.includes("race_id=in.") ? rows.entries : rows.today),
  race_results: (url) => (url.includes("race_id=in.") ? rows.results : null),
};


// ---- 作り直しモック E: 節ごとの通算（各節の終わりの時点の通算）。作り物のデータ ----
const MEET_LABELS = ["7/10", "7/24", "8/7", "8/21", "9/4", "9/18", "10/2"]; // 各節の最終日（今節は 10/5 から）
const MIN_N = 30; // 通算の走数がこれ未満の節は点を描かない（今の図と同じ下限）
const fr = (x) => x - Math.floor(x);
const runsOf = (m, k) => 5 + Math.floor(fr(Math.sin(m * 12.7 + k * 4.1) * 9871.3) * 7); // 1節 5〜11走
const baseOf = (m) => Math.max(1, 70 - 6.5 * (m - 31));
const valOf = (m, k) => Math.min(100, Math.max(0, baseOf(m) + (fr(Math.sin(m * 91.7 + k * 13.3) * 43758.5) - 0.5) * 30));
const MOTORS = Array.from({ length: 12 }, (_, i) => 31 + i);
// 節ごとの通算: k 節目の終わりまでの走数と率。走数が MIN_N 未満なら null
const cumAt = (m, k) => { let n = 0, s = 0; for (let j = 0; j <= k; j += 1) { n += runsOf(m, j); s += valOf(m, j) * runsOf(m, j); } return { n, v: n >= MIN_N ? s / n : null }; };
const stat = (k) => {
  const vs = MOTORS.map((m) => cumAt(m, k).v).filter((v) => v != null).sort((a, b) => a - b);
  if (vs.length < 4) return null;
  const q = (p) => vs[Math.round((vs.length - 1) * p)];
  return { lo: q(0.25), hi: q(0.75), avg: vs.reduce((a, b) => a + b, 0) / vs.length };
};
const PICK = 36;
const panel = (meets) => {
  const ks = Array.from({ length: meets }, (_, k) => k);
  return { meets, labels: MEET_LABELS.slice(0, meets), line: ks.map((k) => cumAt(PICK, k)), stats: ks.map((k) => stat(k)) };
};

const BUILD2 = `(() => {
const NS = "http://www.w3.org/2000/svg";
const mk = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
const txt = (x, y, s, attrs = {}) => { const e = mk("text", { x, y, ...attrs }); e.textContent = s; return e; };
window.__meetChart = ({ W, H, labels, line, stats, lo, hi, step }) => {
  const PAD = { l: 36, t: 12, b: 22, r: W < 600 ? 78 : 150 };
  const M = labels.length;
  const x = (i) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(1, M - 1);
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const svg = mk("svg", { viewBox: "0 0 " + W + " " + H, width: "100%" });
  for (let v = lo; v <= hi; v += step) { svg.append(mk("line", { x1: PAD.l, x2: W - PAD.r + 4, y1: y(v), y2: y(v), class: "tl-grid" })); svg.append(txt(PAD.l - 5, y(v) + 4, v === hi ? v + "%" : v, { "text-anchor": "end", class: "tl-tick" })); }
  labels.forEach((lb, i) => { if (W >= 600 || M <= 4 || i % 2 === (M - 1) % 2) svg.append(txt(x(i), H - 5, lb, { "text-anchor": "middle", class: "tl-tick" })); });
  const ok = (arr) => arr.map((a, i) => ({ ...a, i })).filter((a) => a.v != null);
  const bs = stats.map((s, i) => (s ? { i, lo: s.lo, hi: s.hi } : null)).filter(Boolean);
  if (bs.length >= 2) svg.append(mk("polygon", { points: bs.map((b) => x(b.i) + "," + y(b.hi)).concat(bs.slice().reverse().map((b) => x(b.i) + "," + y(b.lo))).join(" "), fill: "var(--text-secondary)", opacity: "0.16" }));
  const av = stats.map((s, i) => (s ? { i, v: s.avg } : null)).filter(Boolean);
  if (av.length >= 2) svg.append(mk("polyline", { points: av.map((a) => x(a.i) + "," + y(a.v)).join(" "), fill: "none", stroke: "var(--text-secondary)", "stroke-width": 1.6, "stroke-dasharray": "5 4" }));
  const pts = ok(line);
  if (pts.length >= 2) svg.append(mk("polyline", { points: pts.map((p) => x(p.i) + "," + y(p.v)).join(" "), fill: "none", stroke: "var(--text-primary)", "stroke-width": 3.4, "stroke-linejoin": "round" }));
  pts.forEach((p) => svg.append(mk("circle", { cx: x(p.i), cy: y(p.v), r: 4.2, fill: "var(--text-primary)" })));
  if (!pts.length) svg.append(txt(PAD.l + 6, PAD.t + (H - PAD.t - PAD.b) / 2, "30走たまるまで描かない", { class: "tl-tick", fill: "var(--text-secondary)" }));
  const last = pts.at(-1);
  if (last) {
    let yy = y(last.v);
    const a = av.at(-1);
    const ya = a ? y(a.v) : null;
    const items = [{ y: yy, text: "36 " + last.v.toFixed(1) + "%", strong: true }];
    if (a) items.push({ y: ya, text: "平均 " + a.v.toFixed(1) + "%" });
    items.sort((p, q) => p.y - q.y);
    let prev = -1e9;
    items.forEach((it) => {
      const t = Math.max(it.y, prev + 14); prev = t;
      svg.append(mk("line", { x1: x(last.i) + 5, y1: it.y, x2: W - PAD.r + 12, y2: t, class: "tl-leader" }));
      svg.append(txt(W - PAD.r + 16, t + 4, it.text, { class: "tl-end-mark", style: it.strong ? "font-size:12px;font-weight:700;fill:var(--text-primary)" : "font-size:11px;fill:var(--text-secondary)" }));
    });
  }
  return svg;
};
})()`;

for (const [w, h] of [[375, 812], [1440, 900]]) {
  test(`meet ${w}`, async ({ page }) => {
    test.setTimeout(300000);
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: "light" });
    await page.route("**/api/predictions/**", (route) =>
      route.fulfill({ json: { generatedAt: `${DAY}T00:00:00Z`, updatedAt: `${DAY}T00:00:00Z`, races: Array.from({ length: 12 }, (_, i) => ({ raceId: id(DAY, i + 1), venueCode: V, raceNumber: i + 1, startTime: `${10 + i}:30`, raceGrade: "G3", raceTitle: "推移杯", entries: [], predictions: {}, exhibitionData: [], result: null })) } }),
    );
    await page.route(/\/rest\/v1\/([a-z_]+)\?/, (route) => {
      const url = route.request().url();
      const table = url.match(/\/rest\/v1\/([a-z_]+)\?/)[1];
      const body = handlers[table]?.(url);
      if (body == null) return route.fallback();
      const q = new URL(url).searchParams;
      const from = Number(q.get("offset") ?? 0);
      return route.fulfill({ json: body.slice(from, from + Number(q.get("limit") ?? body.length)) });
    });
    await page.clock.setFixedTime(new Date(`${DAY}T09:00:00+09:00`));
    await page.goto(`/venue/${V}`, { waitUntil: "domcontentloaded" });
    await page.addStyleTag({ content: "header { display: none !important; }" });
    const trend = page.getByTestId("venue-meet-motors-trend");
    await page.getByTestId("venue-meet-motors").scrollIntoViewIfNeeded();
    await expect(trend).toBeVisible({ timeout: 60000 });
    await page.locator(".vmm-more").click();
    await page.getByTestId("venue-meet-motors-row").filter({ has: page.locator(".vmm-motor", { hasText: /^36$/ }) }).click();
    await page.waitForTimeout(300);
    await trend.scrollIntoViewIfNeeded();
    await trend.screenshot({ path: `tmp-shots/re-now-${w}.png` });
    const width = await trend.locator(".tl-frame").evaluate((el) => el.getBoundingClientRect().width);
    await page.evaluate(BUILD2);
    const p7 = panel(7), p5 = panel(5), p4 = panel(4);
    const all = [p7, p5, p4].flatMap((p) => [...p.line.map((l) => l.v), ...p.stats.flatMap((s) => (s ? [s.lo, s.hi] : []))]).filter((v) => v != null);
    const lo = Math.max(0, Math.floor(Math.min(...all) / 10) * 10 - 10), hi = Math.ceil(Math.max(...all) / 10) * 10 + 10;
    await page.evaluate(({ width, p7, p5, p4, lo, hi }) => {
      const root = document.querySelector('[data-testid="venue-meet-motors-trend"]');
      const frame = root.querySelector(".tl-frame");
      root.querySelector("h3").textContent = "節ごとの通算の推移";
      // 説明の3行は「?」へ畳む: 1行＋丸い「?」（実装は TermHintButton）
      const sw = root.querySelector(".tl-swatches");
      const line = document.createElement("p"); line.className = "tl-pick-hint"; line.style.cssText = "margin:4px 0 6px;display:flex;align-items:center;gap:6px";
      line.innerHTML = "各節の終わりの通算（表の2連率と同じ定義）<span style=\"display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:1px solid var(--border-hairline);border-radius:50%;font-weight:700\">?</span>";
      sw.replaceWith(line);
      const mkCap = (s) => { const c = document.createElement("p"); c.className = "tl-pick-hint"; c.style.cssText = "margin:10px 0 0;font-weight:700;color:var(--text-primary)"; c.textContent = s; return c; };
      const big = window.__meetChart({ W: Math.round(width), H: 270, ...p7, lo, hi, step: 10 });
      frame.replaceChildren(big);
      const small = document.createElement("div");
      small.append(mkCap("入れ替えから5節後（点は2つ）"), window.__meetChart({ W: Math.round(width), H: 170, ...p5, lo, hi, step: 10 }), mkCap("入れ替えから4節後（点は1つ。点だけ描く）"), window.__meetChart({ W: Math.round(width), H: 170, ...p4, lo, hi, step: 10 }));
      frame.after(small);
    }, { width, p7, p5, p4, lo, hi });
    await trend.screenshot({ path: `tmp-shots/re-E-${w}.png` });
    // 図の上の7節後だけの切り抜き（今との並べ用）
    await trend.locator(".tl-frame").screenshot({ path: `tmp-shots/re-E-main-${w}.png` });
    console.log("POINTS", JSON.stringify({ p7: p7.line.map((l) => l.v?.toFixed(1) ?? null), p5: p5.line.map((l) => l.v?.toFixed(1) ?? null), p4: p4.line.map((l) => l.v?.toFixed(1) ?? null), n: p7.line.map((l) => l.n) }));
  });
}
