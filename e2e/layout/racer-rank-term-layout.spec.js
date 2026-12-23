// 選手ページの「全国順位」の今期のタブ（src/components/racer/RacerRankTerm.jsx、オーナー承認 2026-12-21 の案 v2）。
// 全ての幅: 既定は今の級の期のタブ。今期のタブを押すと、A1 の条件と今の値の表（5行）・勝率と2連対率の帯・全選手の上位20%の線が出る。
// 表は判定の文字を出さない。横にはみ出さない。1200px 未満は表が帯より上、1200px 以上は表が左・帯が右に並ぶ。
// 全選手の材料（racer_period_stats・racer_term_stats）は作り物の固定の応答に差し替える（1000行を超えるので .range() の複数ページ）。値は実数ではない。
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const ME = 4320;
const N = 1200;
const wave = (i, salt) => {
  const x = Math.sin(i * 7.31 + salt * 3.17) * 9301.7;
  return x - Math.floor(x);
};

// 確定の期（既定のタブ）。4320 は全指標で線に届く
const periodRows = () =>
  Array.from({ length: N }, (_, i) => {
    const id = i === 0 ? ME : 2000 + i;
    const starts = 80 + Math.floor(wave(i, 1) * 90);
    const first = Math.floor(starts * (0.05 + wave(i, 2) * 0.3));
    const second = Math.floor(starts * (0.05 + wave(i, 3) * 0.2));
    return {
      racer_id: id, win_rate: (3 + wave(i, 4) * 5).toFixed(2), top2_rate: ((100 * (first + second)) / starts).toFixed(1),
      first_count: first, second_count: second, starts, avg_st: (0.11 + wave(i, 5) * 0.1).toFixed(2), grade: "B1", c1_entries: 30, c1_p1: 12,
    };
  });

// 今期: 1選手あたり一般と G1 の2行（1,200人×2行=2,400行）
const termRows = () =>
  Array.from({ length: N }, (_, i) => {
    const id = i === 0 ? ME : 2000 + i;
    const p = (s) => Math.floor(wave(i, s) * 8);
    const base = { racer_id: id, is_final: false, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0 };
    return [
      { ...base, race_grade: "ippan", p1: p(6) + (i === 0 ? 12 : 0), p2: p(7), p3: p(8), p4: p(9), p5: p(10), p6: p(11) },
      { ...base, race_grade: "G1", p1: p(12), p2: p(13), p3: p(14), p4: p(15), p5: p(16), p6: p(17) },
    ];
  }).flat();

const selectOf = (url) => (url.searchParams.get("select") ?? "").replaceAll(" ", "");
const isPeriodRank = (url) => url.pathname.endsWith("/rest/v1/racer_period_stats") && /^racer_id,.*first_count/.test(selectOf(url));
const isTermRank = (url) => url.pathname.endsWith("/rest/v1/racer_term_stats") && /^racer_id,race_grade/.test(selectOf(url));

async function servePages(page, match, all) {
  await page.route(match, (route) => {
    const url = new URL(route.request().url());
    const from = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
    return route.fulfill({ status: 206, headers: { "content-range": `${from}-${from + limit - 1}/*` }, json: all.slice(from, from + limit) });
  });
}

const rectOf = (loc) => loc.first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
});

async function openTermTab(page) {
  await servePages(page, isPeriodRank, periodRows());
  await servePages(page, isTermRank, termRows());
  await page.goto(`/racer/${ME}`, { waitUntil: "domcontentloaded" });
  const sec = page.locator(".racer-rank");
  await expect(sec.locator("[data-testid='racer-rank-tab-period']")).toHaveAttribute("aria-selected", "true", { timeout: 30000 });
  await expect(sec.locator(".racer-rank-row")).toHaveCount(4);
  await sec.locator("[data-testid='racer-rank-tab-term']").click();
  await expect(sec.locator("[data-testid='racer-rank-cond'] tbody tr")).toHaveCount(5, { timeout: 30000 });
  return sec;
}

test.describe("レイアウト: 選手ページの全国順位の今期のタブ", () => {
  test("今期のタブで、A1 の条件の表・2つの帯・上位20%の線が出て、判定の文字を出さず、はみ出さない", async ({ page }) => {
    const sec = await openTermTab(page);
    await expect(sec.locator("[data-testid='racer-rank-tab-term']")).toHaveAttribute("aria-selected", "true");
    await expect(sec.locator(".racer-rank-row")).toHaveCount(2);
    const table = sec.locator("[data-testid='racer-rank-cond']");
    await expect(table).toContainText("90走以上");
    await expect(table).toContainText("上位20%以内");
    await expect(table).toContainText(/出走のある[\d,]+人の中/);
    await expect(table).toContainText("今の値は目安");
    await expect(sec.locator(".racer-rank-a1-tag")).toContainText(/上位20% \d\.\d{2}/);
    await expect(table).toContainText(/今の線 \d\.\d{2}/);
    // 札は本人の縦線の上に重ならない（重なると札が本人の値に読める。visual-designer 2026-12-23）
    const strip = sec.locator(".racer-rank-strip--line");
    const [tag, pin] = [await rectOf(strip.locator(".racer-rank-a1-tag")), await rectOf(strip.locator(".racer-rank-pin"))];
    const pinX = (pin.left + pin.right) / 2;
    expect(pinX < tag.left || pinX > tag.right).toBe(true);
    await expect(sec.locator(".racer-rank-a1")).toHaveCount(1);
    await expect(sec.locator(".racer-rank-line").first()).toContainText("人中");
    await expect(sec).not.toContainText("見込み");
    await expect(sec).toContainText("結果を保証するものではありません");
    await expect(sec).toContainText("20歳以上");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("1200px 未満は、条件の表が帯より上", async ({ page }) => {
    test.skip(page.viewportSize().width >= 1200, viewportSkipReason("1200px 未満だけの並び"));
    const sec = await openTermTab(page);
    const table = await rectOf(sec.locator("[data-testid='racer-rank-cond']"));
    const strip = await rectOf(sec.locator(".racer-rank-strip"));
    expect(table.bottom).toBeLessThanOrEqual(strip.top);
  });

  test("1200px 以上は、条件の表が左・帯が右に並ぶ", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("1200px 以上だけの並び"));
    const sec = await openTermTab(page);
    const table = await rectOf(sec.locator("[data-testid='racer-rank-cond']"));
    const strip = await rectOf(sec.locator(".racer-rank-strip"));
    expect(table.right).toBeLessThanOrEqual(strip.left);
    expect(Math.abs(table.top - strip.top)).toBeLessThan(120);
  });
});
