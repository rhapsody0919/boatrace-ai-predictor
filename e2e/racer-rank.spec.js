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
      top2_rate: (Math.floor((firsts + seconds) / starts * 1000) / 10).toFixed(1),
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
    top2_rate: "38.0",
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

test("全国順位に、4指標の順位・N人中・順位の幅が出る（1000行を超えても全員の中で数える）", async ({ page }) => {
  await routeRankRows(page);
  await page.goto("/racer/4320");
  const sec = page.locator(".racer-rank");
  await expect(sec.locator(".racer-rank-row")).toHaveCount(4, { timeout: 30000 });
  await expect(sec.locator(".racer-rank-line").first()).toContainText("1,650人中");
  await expect(sec.locator(".racer-rank-range").first()).toContainText("順位の幅");
  // 左が1位（4320 の勝率は全国1位）: 本人の点は左端。端の札は値の軸なので順位の数字は入れず「上位／下位」
  const dotLeft = await sec.locator(".racer-rank-dot").first().evaluate((el) => parseFloat(el.style.left));
  expect(dotLeft).toBeLessThan(10);
  await expect(sec.locator(".racer-rank-ends").first()).toContainText("上位");
  await expect(sec.locator(".racer-rank-line").first()).toContainText("1位");
  await expect(sec).toContainText("結果を保証するものではありません");
  await expect(sec).toContainText("20歳以上");
});

test("足切り（1コースの進入10走未満）の指標は順位を出さず、理由を出す", async ({ page }) => {
  const all = rows();
  all[all.length - 1] = { ...all[all.length - 1], c1_entries: 6, c1_p1: 5 };
  await routeRankRows(page, all);
  await page.goto("/racer/4320");
  const sec = page.locator(".racer-rank");
  await expect(sec.locator(".racer-rank-row")).toHaveCount(4, { timeout: 30000 });
  await expect(sec.locator(".racer-rank-row--none")).toHaveCount(1);
  await expect(sec.locator(".racer-rank-row--none")).toContainText("順位を出していません");
});

test("取得に失敗したら「順位なし」にせず、失敗と再読み込みを出す", async ({ page }) => {
  await page.route(isRankQuery, (route) =>
    route.fulfill({ status: 500, json: { message: "boom" } }),
  );
  await page.goto("/racer/4320");
  await expect(page.locator("#racer-rank .inline-fetch-error")).toBeVisible({ timeout: 30000 });
});
