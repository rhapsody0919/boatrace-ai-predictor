// /grandprix の PC（1200px 以上）は本文を 1200px に広げ、賞金｜この1年の優勝、水面｜過去の優勝戦だけを2列にする。賞金は長い優勝の一覧の横で貼り付く（オーナー承認 2026-12-11）。図・勝ち上がり・日程は全幅、FAQ 等は 800px。1199px 以下は1列のまま
// 当てる所は GrandPrixPage.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

const measure = (page) =>
  page.evaluate(() => {
    const main = document.querySelector("main.gp-page");
    const sec = (id) => {
      const e = main.querySelector(`section[aria-labelledby="${id}"]`);
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, width: b.width };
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
  test("1200px 以上は賞金｜優勝・水面｜過去の優勝戦が2列、図と日程は全幅、1199px と 375px は1列", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    test.setTimeout(120000);
    await page.goto("/grandprix", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main.gp-page section[aria-labelledby="gp-caution-h"]')).toBeVisible({ timeout: 60000 });

    const pc = await measure(page);
    expect(pc.inner, "本文の幅").toBeGreaterThan(1100);
    for (const [a, b] of [["prize", "wins"], ["water", "past"]]) {
      expect(Math.abs(pc[a].top - pc[b].top), `${a} と ${b} の上端`).toBeLessThan(2);
      expect(pc[a].right, `${a} は ${b} の左`).toBeLessThanOrEqual(pc[b].left);
    }
    for (const k of ["trend", "flow", "days"]) {
      expect(pc[k].width, `${k} は全幅`).toBeGreaterThan(pc.inner - 2);
    }
    expect(pc.faq.width, "よくある質問は読み物の幅").toBeLessThanOrEqual(800);

    // 優勝の一覧の中ほどまで下げても、賞金の順位はヘッダーの下に貼り付いて見える
    const winsHeight = await page.evaluate(() => {
      const w = document.querySelector('main.gp-page section[aria-labelledby="gp-wins-h"]').getBoundingClientRect();
      window.scrollTo(0, w.top + window.scrollY + w.height / 2 - 450);
      return w.height;
    });
    if (winsHeight > 1200) {
      await page.waitForTimeout(300);
      const s = await page.evaluate(() => {
        const header = document.querySelector("header");
        const p = document.querySelector('main.gp-page section[aria-labelledby="gp-prize-h"]').getBoundingClientRect();
        return { headerBottom: header ? header.getBoundingClientRect().bottom : 0, top: p.top, bottom: p.bottom };
      });
      expect(s.top, "賞金はヘッダーに隠れない").toBeGreaterThanOrEqual(s.headerBottom - 1);
      expect(s.bottom, "賞金は画面の中に見える").toBeLessThanOrEqual(900);
      // 優勝の一覧を過ぎたら賞金は付いて来ず、推移の図に重ならない
      const o = await page.evaluate(() => {
        const t = document.querySelector('main.gp-page section[aria-labelledby="gp-trend-h"]');
        window.scrollTo(0, t.getBoundingClientRect().top + window.scrollY - 100);
        const p = document.querySelector('main.gp-page section[aria-labelledby="gp-prize-h"]').getBoundingClientRect();
        return { prizeBottom: p.bottom, trendTop: t.getBoundingClientRect().top };
      });
      expect(o.prizeBottom, "賞金は推移の図の上で止まる").toBeLessThanOrEqual(o.trendTop + 1);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    expect(pc.pageOverflow).toBeLessThanOrEqual(0);

    // 縦の低い画面（1366×768 の機種など）は貼り付けない。貼り付けると下位と出典が画面の下に隠れる
    await page.setViewportSize({ width: page.viewportSize().width, height: 760 });
    await page.waitForTimeout(300);
    const pos = await page.evaluate(
      () => getComputedStyle(document.querySelector('main.gp-page section[aria-labelledby="gp-prize-h"]')).position,
    );
    expect(pos, "縦 760px では賞金を貼り付けない").not.toBe("sticky");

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
