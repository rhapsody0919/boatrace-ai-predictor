// /grandprix の PC（1200px 以上）は本文を 1200px に広げ、水面｜過去の優勝戦だけを2列にする（オーナー承認 2026-12-11）。賞金は全幅で上、その下の優勝の一覧は全幅の2段、賞金の棒のカードは 720px まで（案b、オーナー承認 2026-12-13）。図・勝ち上がり・日程は全幅、FAQ 等は 800px。1199px 以下は1列のまま
// 当てる所は GrandPrixPage.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

const measure = (page) =>
  page.evaluate(() => {
    const main = document.querySelector("main.gp-page");
    const sec = (id) => {
      const e = main.querySelector(`section[aria-labelledby="${id}"]`);
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width };
    };
    const pad = parseFloat(getComputedStyle(main).paddingLeft) + parseFloat(getComputedStyle(main).paddingRight);
    return {
      inner: main.getBoundingClientRect().width - pad,
      prize: sec("gp-prize-h"),
      trend: sec("gp-trend-h"),
      wins: sec("gp-wins-h"),
      flow: sec("gp-flow-h"),
      water: sec("gp-water-h"),
      past: sec("gp-past-h"),
      days: sec("gp-days-h"),
      faq: sec("gp-faq-h"),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe("レイアウト: /grandprix の PC の節の並び", () => {
  test("1200px 以上は賞金が上・優勝が下でどちらも全幅、優勝の一覧は2段、水面｜過去の優勝戦が2列、図と日程は全幅、1199px と 375px は1列", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    test.setTimeout(120000);
    await page.goto("/grandprix", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main.gp-page section[aria-labelledby="gp-caution-h"]')).toBeVisible({ timeout: 60000 });
    // 優勝の一覧は後から取得して出る。出る前に測ると賞金と優勝の高さが変わる
    await expect(page.locator('main.gp-page section[aria-labelledby="gp-wins-h"] .gpw-racer')).toHaveCount(18, { timeout: 60000 });

    const pc = await measure(page);
    expect(pc.inner, "本文の幅").toBeGreaterThan(1100);
    expect(Math.abs(pc.water.top - pc.past.top), "水面と過去の優勝戦の上端").toBeLessThan(2);
    expect(pc.water.right, "水面は過去の優勝戦の左").toBeLessThanOrEqual(pc.past.left);
    for (const k of ["prize", "wins", "trend", "flow", "days"]) {
      expect(pc[k].width, `${k} は全幅`).toBeGreaterThan(pc.inner - 2);
    }
    expect(pc.wins.top, "優勝は賞金の下").toBeGreaterThanOrEqual(pc.prize.bottom);
    expect(pc.faq.width, "よくある質問は読み物の幅").toBeLessThanOrEqual(800);
    const barCard = await page.locator('main.gp-page section[aria-labelledby="gp-prize-h"] .gp-prize').boundingBox();
    expect(barCard.width, "賞金の棒のカードは 720px まで").toBeLessThanOrEqual(720);

    // 優勝の一覧は2段（分かれ目は高さで動く）。2段目の頭は1段目の右で、上端がそろう
    const cols = await page.evaluate(() => {
      const items = [...document.querySelectorAll('main.gp-page section[aria-labelledby="gp-wins-h"] .gpw-racer')];
      const boxes = items.map((e) => e.getBoundingClientRect());
      const head = boxes.find((r) => r.left > boxes[0].right);
      return {
        n: items.length,
        lefts: new Set(boxes.map((r) => Math.round(r.left))).size,
        top0: boxes[0].top,
        topHead: head ? head.top : null,
      };
    });
    expect(cols.n, "優勝の一覧は18人").toBe(18);
    expect(cols.lefts, "優勝の一覧は2段").toBe(2);
    expect(Math.abs(cols.topHead - cols.top0), "2段の上端がそろう").toBeLessThan(2);

    // 賞金は上下に並ぶので貼り付けない（貼り付けると下の優勝の一覧に重なる）
    const pos = await page.evaluate(
      () => getComputedStyle(document.querySelector('main.gp-page section[aria-labelledby="gp-prize-h"]')).position,
    );
    expect(pos, "賞金を貼り付けない").not.toBe("sticky");
    expect(pc.pageOverflow).toBeLessThanOrEqual(0);

    for (const w of [1199, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(300);
      const m = await measure(page);
      for (const k of ["prize", "wins", "water", "past"]) {
        expect(Math.abs(m[k].width - m.trend.width), `${w}px の ${k} は1列`).toBeLessThan(2);
      }
      expect(m.wins.top, `${w}px は優勝が推移の図の下`).toBeGreaterThan(m.trend.top);
      expect(m.pageOverflow).toBeLessThanOrEqual(0);
    }
  });
});
