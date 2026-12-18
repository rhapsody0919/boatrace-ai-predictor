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


// ---- 作り直しのモック（A: 月ごとの率 / B: 表の各行に小さな折れ線 / C: 帯＋平均＋選んだ号機）。作り物のデータ ----
const ALL_MONTHS = ["7月", "8月", "9月", "10月"];
const MONTHS = ["7月", "8月", "9月"]; // 描く月（10月は4走なので描かない）
const RUNS = [30, 31, 29, 4]; // 10月は今節の前の4日だけ（走数が少ない月）
const MIN_RUNS = 10;
const base = (m) => Math.max(1, 70 - 6.5 * (m - 31));
const noise = (m, k) => { const x = Math.sin(m * 91.7 + k * 13.3) * 43758.5453; return (x - Math.floor(x) - 0.5) * 28; };
const SERIES = Object.fromEntries(Array.from({ length: 12 }, (_, i) => 31 + i).map((m) => [m, ALL_MONTHS.map((_, k) => {
  const v = Math.min(100, Math.max(0, base(m) + noise(m, k)));
  return { v: RUNS[k] < MIN_RUNS ? Math.round(v / 25) * 25 : Math.round(v * 10) / 10, n: RUNS[k] };
})]));

const BUILD = `(() => {
const NS = "http://www.w3.org/2000/svg";
const mk = (tag, attrs = {}, kids = []) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); kids.forEach((c) => e.append(c)); return e; };
const txt = (x, y, s, attrs = {}) => { const e = mk("text", { x, y, ...attrs }); e.textContent = s; return e; };
window.__chart = ({ W, H, lo, hi, step = 20, lines, band, avg, labels, tone }) => {
  const PAD = { l: 36, t: 14, b: 22, r: W < 600 ? 78 : 150 };
  const x = (i) => PAD.l + (i * (W - PAD.l - PAD.r)) / (MONTHS.length - 1);
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const svg = mk("svg", { viewBox: "0 0 " + W + " " + H, width: "100%" });
  for (let v = lo; v <= hi; v += step) { svg.append(mk("line", { x1: PAD.l, x2: W - PAD.r + 4, y1: y(v), y2: y(v), class: "tl-grid" })); svg.append(txt(PAD.l - 5, y(v) + 4, v === hi ? v + "%" : v, { "text-anchor": "end", class: "tl-tick" })); }
  MONTHS.forEach((mo, i) => svg.append(txt(x(i), H - 5, mo, { "text-anchor": "middle", class: "tl-tick" })));
  if (band) {
    const ok = band.filter((b) => b.ok);
    svg.append(mk("polygon", { points: ok.map((b) => x(b.i) + "," + y(b.hi)).concat(ok.slice().reverse().map((b) => x(b.i) + "," + y(b.lo))).join(" "), fill: "var(--text-secondary)", opacity: "0.16" }));
  }
  if (avg) {
    const ok = avg.filter((a) => a.ok);
    svg.append(mk("polyline", { points: ok.map((a) => x(a.i) + "," + y(a.v)).join(" "), fill: "none", stroke: "var(--text-secondary)", "stroke-width": 1.6, "stroke-dasharray": "5 4" }));
  }
  lines.forEach((l) => {
    const g = mk("g", { class: "tl-s tl-s-" + l.tone + (l.picked ? " is-picked" : ""), opacity: l.dim ? 0.32 : 1 });
    const ok = l.pts.filter((p) => p.n >= ${MIN_RUNS} && p.i < MONTHS.length);
    g.append(mk("polyline", { class: "tl-core", points: ok.map((p) => x(p.i) + "," + y(p.v)).join(" "), style: l.picked ? "stroke:var(--text-primary);stroke-width:3.6px" : "" }));
    ok.forEach((p) => g.append(mk("circle", { cx: x(p.i), cy: y(p.v), r: l.picked ? 4 : 2.6, fill: l.picked ? "var(--text-primary)" : "var(--tl-core)", stroke: l.picked ? "var(--text-primary)" : "var(--tl-core)", "stroke-width": 1.5 })));
    svg.append(g);
  });
  // 右端の札（重なりは下へずらす）
  let last = -1e9;
  labels.slice().sort((a, b) => y(a.v) - y(b.v)).forEach((lb) => {
    const yy = Math.max(y(lb.v), last + 13); last = yy;
    svg.append(mk("line", { x1: x(MONTHS.length - 1) + 3, y1: y(lb.v), x2: W - PAD.r + 12, y2: yy, class: "tl-leader" }));
    const t = txt(W - PAD.r + 16, yy + 4, lb.text, { class: "tl-end-mark tl-s-" + lb.tone, style: lb.picked ? "font-size:12px;fill:var(--text-primary)" : "" }); svg.append(t);
  });
  return svg;
};
})()`;

const TONE = (m) => (m <= 35 ? `hi${Math.min(5, m - 30)}` : m >= 38 ? `lo${Math.min(5, 43 - m)}` : "muted");

for (const [w, h] of [[375, 812], [1440, 900]]) {
  test(`redesign ${w}`, async ({ page }) => {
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
    const section = page.getByTestId("venue-meet-motors");
    const trend = page.getByTestId("venue-meet-motors-trend");
    await section.scrollIntoViewIfNeeded();
    await expect(trend).toBeVisible({ timeout: 60000 });
    await page.addStyleTag({ content: "header { display: none !important; }" });
    await page.evaluate((m) => { window.MONTHS = m; }, MONTHS);
    await page.evaluate(BUILD);
    // 今の図（#5148、36号機を選んだ状態）
    await page.getByTestId("venue-meet-motors-row").first().scrollIntoViewIfNeeded();
    await page.locator(".vmm-more").click();
    await page.getByTestId("venue-meet-motors-row").filter({ has: page.locator(".vmm-motor", { hasText: /^36$/ }) }).click();
    await page.waitForTimeout(300);
    await trend.scrollIntoViewIfNeeded();
    await trend.screenshot({ path: `tmp-shots/rd-now-${w}.png` });
    await section.screenshot({ path: `tmp-shots/rd-now-section-${w}.png` });
    const width = await trend.locator(".tl-frame").evaluate((el) => el.getBoundingClientRect().width);
    const S = SERIES;
    const lines = (picked, dimOthers) => Object.entries(S).map(([m, pts]) => ({ tone: TONE(+m), pts: pts.map((p, i) => ({ ...p, i })), picked: +m === picked, dim: dimOthers && +m !== picked }));
    const finite = Object.values(S).flat().filter((p) => p.n >= MIN_RUNS).map((p) => p.v);
    const lo = Math.max(0, Math.floor(Math.min(...finite) / 20) * 20), hi = Math.min(100, Math.ceil(Math.max(...finite) / 20) * 20);

    // A: 月ごとの2連率（その月だけ）。縦軸はデータの範囲。右端の札は上位3・下位2・選んだ号機だけ
    await page.evaluate(({ width, lo, hi, lines, labels }) => {
      const root = document.querySelector('[data-testid="venue-meet-motors-trend"]');
      const frame = root.querySelector(".tl-frame");
      const svg = window.__chart({ W: Math.round(width), H: 300, lo, hi, lines, labels });
      frame.replaceChildren(svg);
      root.querySelector("h3").textContent = "月ごとの2連率";
      const note = document.createElement("p"); note.className = "tl-pick-hint"; note.style.margin = "4px 0 8px";
      note.textContent = "その月だけの率。10月は4走なので描かない（走数10未満の月は描かない）";
      root.querySelector(".tl-swatches").replaceWith(note);
    }, { width, lo, hi, lines: lines(36, true), labels: [31, 32, 33, 36, 41, 42].map((m) => ({ v: S[m].filter((p) => p.n >= MIN_RUNS).at(-1).v, text: `${m}  ${S[m].filter((p) => p.n >= MIN_RUNS).at(-1).v.toFixed(1)}%`, tone: TONE(m), picked: m === 36 })) });
    await trend.screenshot({ path: `tmp-shots/rd-A-${w}.png` });

    // ---- C: 帯（12機の真ん中半分）＋12機の平均（点線）＋選んだ号機の線だけ ----
    const stat = (k) => { const vs = Object.values(S).map((pts) => pts[k].v).sort((a, b) => a - b); const q = (p) => vs[Math.round((vs.length - 1) * p)]; return { lo: q(0.25), hi: q(0.75), avg: vs.reduce((a, b) => a + b, 0) / vs.length }; };
    const st = MONTHS.map((_, k) => stat(k));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.addStyleTag({ content: "header { display: none !important; }" });
    await expect(trend).toBeVisible({ timeout: 60000 });
    await page.evaluate((m) => { window.MONTHS = m; }, MONTHS);
    await page.evaluate(BUILD);
    await page.evaluate(({ width, lines, band, avg, labels }) => {
      const root = document.querySelector('[data-testid="venue-meet-motors-trend"]');
      const frame = root.querySelector(".tl-frame");
      frame.replaceChildren(window.__chart({ W: Math.round(width), H: 300, lo: 0, hi: 100, lines, band, avg, labels }));
      root.querySelector("h3").textContent = "月ごとの2連率";
      const note = document.createElement("p"); note.className = "tl-pick-hint"; note.style.margin = "4px 0 8px";
      note.innerHTML = "太線: 選んだ号機　点線: 12機の平均　灰の帯: 12機の真ん中半分（上位・下位の4分の1ずつを除く）<br>その月だけの率。10月は4走なので描かない";
      root.querySelector(".tl-swatches").replaceWith(note);
    }, { width, lines: lines(36, false).filter((l) => l.picked), band: st.map((b, i) => ({ i, lo: b.lo, hi: b.hi, ok: true })), avg: st.map((b, i) => ({ i, v: b.avg, ok: true })), labels: [{ v: S[36][2].v, text: `36  ${S[36][2].v.toFixed(1)}%`, tone: "muted", picked: true }, { v: st[2].avg, text: `平均 ${st[2].avg.toFixed(0)}%`, tone: "lo3" }] });
    await page.getByTestId("venue-meet-motors-trend").screenshot({ path: `tmp-shots/rd-C-${w}.png` });


    // ---- D: C の形を通算で（決まりの「公式の累積を節ごとの点で描く」に沿う）。帯＝12機の通算の真ん中半分、点線＝12機の平均、太線＝選んだ号機の通算 ----
    const cum = (m, k) => { const pts = S[m].slice(0, k + 1); const n = pts.reduce((a, p) => a + p.n, 0); return pts.reduce((a, p) => a + p.v * p.n, 0) / n; };
    const cst = MONTHS.map((_, k) => { const vs = Object.keys(S).map((m) => cum(+m, k)).sort((a, b) => a - b); const q = (pp) => vs[Math.round((vs.length - 1) * pp)]; return { lo: q(0.25), hi: q(0.75), avg: vs.reduce((a, b) => a + b, 0) / vs.length }; });
    const cl = MONTHS.map((_, k) => cum(36, k));
    const lo2 = Math.floor(Math.min(...cst.map((b) => b.lo), ...cl) / 10) * 10 - 10, hi2 = Math.ceil(Math.max(...cst.map((b) => b.hi), ...cl) / 10) * 10 + 10;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.addStyleTag({ content: "header { display: none !important; }" });
    await expect(trend).toBeVisible({ timeout: 60000 });
    await page.evaluate((m) => { window.MONTHS = m; }, MONTHS);
    await page.evaluate(BUILD);
    await page.evaluate(({ width, lines, band, avg, labels, lo, hi }) => {
      const root = document.querySelector('[data-testid="venue-meet-motors-trend"]');
      const frame = root.querySelector(".tl-frame");
      frame.replaceChildren(window.__chart({ W: Math.round(width), H: 280, lo, hi, step: 10, lines, band, avg, labels }));
      root.querySelector("h3").textContent = "通算の推移";
      const note = document.createElement("p"); note.className = "tl-pick-hint"; note.style.margin = "4px 0 8px";
      note.innerHTML = "太線: 選んだ号機　点線: 12機の平均　灰の帯: 12機の真ん中半分（?）<br>月末ごとの通算（表の2連率と同じ定義）。縦軸は値の範囲に合わせている";
      root.querySelector(".tl-swatches").replaceWith(note);
    }, { width, lo: lo2, hi: hi2, lines: [{ tone: "muted", pts: cl.map((v, i) => ({ v, n: 99, i })), picked: true }], band: cst.map((b, i) => ({ i, lo: b.lo, hi: b.hi, ok: true })), avg: cst.map((b, i) => ({ i, v: b.avg, ok: true })), labels: [{ v: cl[2], text: `36 ${cl[2].toFixed(1)}%`, tone: "muted", picked: true }, { v: cst[2].avg, text: `平均 ${cst[2].avg.toFixed(1)}%`, tone: "lo3" }] });
    await page.getByTestId("venue-meet-motors-trend").screenshot({ path: `tmp-shots/rd-D-${w}.png` });

    // ---- B: 大きな図をやめ、表の各行に月ごとの2連率の小さな折れ線 ----
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.addStyleTag({ content: "header { display: none !important; }" });
    await expect(trend).toBeVisible({ timeout: 60000 });
    await page.evaluate(({ S, MONTHS }) => {
      const NS = "http://www.w3.org/2000/svg";
      const spark = (pts) => {
        const W = 70, H = 30, x = (i) => 3 + (i * (W - 6)) / (MONTHS.length - 1), y = (v) => 3 + (1 - (v - 10) / 80) * (H - 6);
        const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", W); svg.setAttribute("height", H); svg.style.verticalAlign = "middle";
        const ok = pts.slice(0, MONTHS.length);
        const pl = document.createElementNS(NS, "polyline"); pl.setAttribute("points", ok.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")); pl.setAttribute("fill", "none"); pl.setAttribute("stroke", "var(--text-secondary)"); pl.setAttribute("stroke-width", "1.6");
        const base = document.createElementNS(NS, "line"); base.setAttribute("x1", 3); base.setAttribute("x2", W - 3); base.setAttribute("y1", y(50)); base.setAttribute("y2", y(50)); base.setAttribute("stroke", "var(--border-hairline)"); base.setAttribute("stroke-dasharray", "2 2");
        const dot = document.createElementNS(NS, "circle"); dot.setAttribute("cx", x(ok.length - 1)); dot.setAttribute("cy", y(ok.at(-1).v)); dot.setAttribute("r", 2.6); dot.setAttribute("fill", "var(--text-primary)");
        svg.append(base, pl, dot); return svg;
      };
      document.querySelector('[data-testid="venue-meet-motors-trend"]').style.display = "none";
      document.querySelector(".vmm-pair").style.gridTemplateColumns = "1fr";
      const table = document.querySelector(".vmm-table");
      const thr = table.querySelector("thead tr"); const th = document.createElement("th"); th.className = "vmm-wide"; th.textContent = "月ごとの2連率"; thr.insertBefore(th, thr.lastElementChild);
      table.querySelectorAll("tbody tr").forEach((tr) => {
        const m = tr.querySelector(".vmm-motor").textContent.trim(); const pts = S[m];
        const td = document.createElement("td"); td.className = "vmm-wide"; td.append(spark(pts)); tr.insertBefore(td, tr.lastElementChild);
        const sub = tr.querySelector(".vmm-narrow"); const w = document.createElement("span"); w.append(spark(pts)); w.style.marginLeft = "6px"; sub.append(w);
      });
      const note = document.createElement("p"); note.className = "vmm-desc"; note.textContent = "各行の折れ線は、7月・8月・9月のその月だけの2連率（点線は50%、点が9月）。走数が10未満の月（10月は4走）は描かない";
      table.after(note);
    }, { S, MONTHS });
    await section.screenshot({ path: `tmp-shots/rd-B-${w}.png` });
  });
}
