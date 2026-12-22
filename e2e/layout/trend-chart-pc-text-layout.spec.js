// PC（1200px 以上）で推移の図の周りの字（押す案内・押した値の枠・艇番の札・全幅の展示の図の目盛りと右端）が画面の上で 13px 以上。1199px は今のまま、全幅の図の字ははみ出さず重ならない（pc-zero の「13px 未満を作らない」、オーナー 12/9）
// 当てる所は TrendLegend.css・TrendChart.css の @media (min-width: 1200px) と MotorRateTrendChart.jsx の PC の余白
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-29-16-12";

/** 見えている要素の画面の上の字の大きさ（px）。svg の中は viewBox の拡大を掛ける */
const shown = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => {
          const svg = el.closest("svg");
          const vb = svg?.viewBox?.baseVal;
          const k = vb && vb.width ? svg.getBoundingClientRect().width / vb.width : 1;
          return parseFloat(getComputedStyle(el).fontSize) * k;
        }),
    selector,
  );

async function minOf(page, selector) {
  const px = await shown(page, selector);
  expect(px.length, `${selector} が見える`).toBeGreaterThan(0);
  return Math.min(...px);
}

async function openMotorDrill(page) {
  await page.goto(`${RACE}?tab=motor`, { waitUntil: "domcontentloaded" });
  await page.locator(".motor-ranking-row").first().locator("td").nth(1).click();
  await expect(page.locator(".mrt--fit svg")).toBeVisible({ timeout: 60000 });
}

test.describe("レイアウト: PC の推移の図の周りの字（2026-12-12）", () => {
  test("基本情報: 押す案内と艇番の札は 1200px 以上で 13px 以上、1199px は今のまま", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の組で幅を変えて見る"));
    await page.goto(`${RACE}?tab=basic`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".race-basic-info-tab .tl-pick-hint").first()).toBeVisible({ timeout: 30000 });
    expect(await minOf(page, ".race-basic-info-tab .tl-pick-hint"), "押す案内").toBeGreaterThanOrEqual(12.95);
    // 押す案内は読み込み中の段から出るので、図の札が描かれるのを待ってから数える（待たないと 0 個で落ちる、#4802）
    await expect(page.locator(".race-basic-info-tab .trc-badge-num").first()).toBeVisible({ timeout: 60000 });
    expect(await minOf(page, ".race-basic-info-tab .trc-badge-num"), "艇番の札").toBeGreaterThanOrEqual(12.95);
    await page.setViewportSize({ width: 1199, height: 900 });
    expect(Math.max(...(await shown(page, ".race-basic-info-tab .tl-pick-hint")))).toBeCloseTo(11, 1);
  });

  test("今節: 押した値の枠の艇番は 1200px 以上で 13px 以上", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の幅だけ"));
    await page.goto(`${RACE}?tab=meet`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".trc-tipboat").first()).toBeVisible({ timeout: 30000 });
    expect(await minOf(page, ".trc-tipboat"), "値の枠の艇番").toBeGreaterThanOrEqual(12.95);
  });

  test("モーターのドリル: 全幅の展示の図の目盛り・右端・値の枠は 13px 以上で、はみ出さず重ならない", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の幅だけ"));
    await openMotorDrill(page);
    for (const sel of [".mrt--fit .tl-tick", ".mrt--fit .tl-end-value", ".mrt--fit .mrt-end-name", ".mrt .tl-pick-hint", ".mrt .tl-pick-label", ".mrt .tl-pick-values li"]) {
      expect(await minOf(page, sel), sel).toBeGreaterThanOrEqual(12.95);
    }
    const bad = await page.evaluate(() => {
      const box = document.querySelector(".mrt--fit").getBoundingClientRect();
      const ts = [...document.querySelectorAll(".mrt--fit svg text")]
        .map((t) => ({ t: t.textContent.trim(), r: t.getBoundingClientRect() }))
        .filter((x) => x.t && x.r.width > 0);
      const out = ts.filter((x) => x.r.left < box.left - 0.5 || x.r.right > box.right + 0.5).map((x) => `はみ出し ${x.t}`);
      ts.forEach((a, i) =>
        ts.slice(i + 1).forEach((b) => {
          const p = a.r;
          const q = b.r;
          if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`重なり ${a.t} / ${b.t}`);
        }),
      );
      return out;
    });
    expect(bad, "全幅の展示の図の字").toEqual([]);
  });
});
