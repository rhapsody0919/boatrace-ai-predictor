import { test, expect } from "./fixtures.js";

/**
 * 選手ページの「全国順位」（案A、承認 2026-12-16）。全選手の公式の今期（racer_period_stats）を固定の応答
 * （1,650人。1000行を超えるので .range() の2ページ）に差し替え、4320 の順位・同率・足切りの扱いを確かめる。
 * 値は試験用の作り物（実数ではない）。
 */
const N = 1650;
const ME = 4320;

// 決まった並びの疑似乱数（試験のたびに同じ表になる）
const rand = (i, salt) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function rows() {
  const out = Array.from({ length: N - 1 }, (_, i) => {
    const starts = 60 + Math.floor(rand(i, 1) * 120);
    const firsts = Math.floor(starts * (0.05 + rand(i, 2) * 0.25));
    const seconds = Math.floor(starts * (0.08 + rand(i, 3) * 0.25));
    const c1 = 20 + Math.floor(rand(i, 4) * 40);
    return {
      racer_id: 1000 + i,
      win_rate: (3.5 + rand(i, 5) * 4).toFixed(2),
      first_count: firsts,
      second_count: seconds,
      starts,
      avg_st: (0.1 + rand(i, 6) * 0.12).toFixed(2),
      grade: "B1",
      c1_entries: c1,
      c1_p1: Math.floor(c1 * (0.2 + rand(i, 7) * 0.6)),
    };
  });
  out.push({
    racer_id: ME,
    win_rate: "7.62",
    first_count: 40,
    second_count: 31,
    starts: 187,
    avg_st: "0.14",
    grade: "A1",
    c1_entries: 96,
    c1_p1: 68,
  });
  return out;
}

// 全選手の順位の材料の問い合わせ（select が racer_id から始まり first_count を含む。ほかの racer_period_stats の問い合わせは録画のまま）
const isRankQuery = (url) =>
  url.pathname.endsWith("/rest/v1/racer_period_stats") &&
  /^racer_id,.*first_count/.test(url.searchParams.get("select") ?? "");

async function routeRankRows(page, all = rows()) {
  // .range(from, to) は offset と limit のクエリになる（Range ヘッダではない）
  await page.route(isRankQuery, (route) => {
    const url = new URL(route.request().url());
    const from = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
    return route.fulfill({
      status: 206,
      headers: { "content-range": `${from}-${from + limit - 1}/*` },
      json: all.slice(from, from + limit),
    });
  });
}


const OUT = "/private/tmp/claude-501/s/311364572531/scratchpad/shots";
for (const [w, h] of [[375, 900], [1440, 1000]]) {
  for (const scheme of ["light", "dark"]) {
    test(`shot ${w} ${scheme}`, async ({ page }) => {
      test.setTimeout(240000);
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ colorScheme: scheme });
      await routeRankRows(page);
      await page.goto("/racer/4320");
      const sec = page.locator("#racer-rank");
      await expect(sec.locator(".racer-rank-row")).toHaveCount(4, { timeout: 60000 });
      await page.evaluate(() => {
        const sec = document.querySelector("#racer-rank");
        sec.querySelector("h2").firstChild.textContent = "テスト選手の";
        const b = document.createElement("div");
        b.textContent = "【試験用のデータ】選手名・値はすべて作り物で、実際の成績ではありません";
        b.style.cssText = "font-weight:700;color:#b00020;background:#fff3f3;padding:4px 8px;margin-bottom:6px;font-size:13px";
        sec.prepend(b);
      });
      await sec.scrollIntoViewIfNeeded();
      await sec.screenshot({ path: `${OUT}/rank-${w}-${scheme}.png` });
    });
  }
}
