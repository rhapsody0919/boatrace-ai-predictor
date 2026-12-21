import { test, expect } from "./fixtures.js";
import { routeFreshNews } from "./racer-fresh-news.js";

/**
 * 選手ページ内の目次（UI/UX 改善 #6、承認 docs/design/racer-wt-uiux-2026-11/mock/approved.md）の固定。
 * - 実在する節だけを、ページの並び（プロフィール → 公式成績 → モーター → 成績 → 調子 → レース一覧 → ニュース）の順に出す
 * - 要約の下にあり、最初の描画から出る（遅れて出て下を押し下げない）
 * - 押すと節の頭が、貼り付いた目次の下に出る。目次はヘッダーの下に貼り付く
 * - #st-trend の飛び先の余白に目次の高さが足される
 * - 1440px（PC）は目次が左の面（.racer-pc__rail）の中の縦の一覧で、押すと節の頭がヘッダーの下に出る（面ごと貼り付く）
 * 録画の再生で 4320、375 と 1440。成績・調子・レース一覧の id は絞り込みの枠の PR（claude/racer-filter-scope）が付ける
 */
for (const viewport of [
  { width: 375, height: 812 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport });
    // 4320 の録画の記事は90日より古く、節ごと出ない。目次に「ニュース」を出すため新しい記事を差し込む
    test.beforeEach(async ({ page }) => {
      await routeFreshNews(page);
    });

    test("画面にある節だけをページの並びの順に出し、最初の描画から出る", async ({
      page,
    }) => {
      // 節 #racer-profile が DOM に入った最初の時点で、目次が既にあるか
      await page.addInitScript(() => {
        new MutationObserver(() => {
          if (window.__tocAtProfile === undefined && document.getElementById("racer-profile")) {
            window.__tocAtProfile = !!document.querySelector("nav.racer-toc");
          }
        }).observe(document, { childList: true, subtree: true });
      });
      await page.goto("/racer/4320");
      const toc = page.locator("nav.racer-toc");
      await expect(toc).toBeVisible({ timeout: 40000 });
      expect(await page.evaluate(() => window.__tocAtProfile)).toBe(true);

      await expect(toc.locator("a").first()).toHaveText("プロフィール");
      await expect(toc.locator("a").last()).toHaveText("ニュース");
      const ids = await toc
        .locator("a")
        .evaluateAll((as) => as.map((a) => a.getAttribute("href").slice(1)));
      const tops = await page.evaluate(
        (list) =>
          list.map((id) => {
            const el = document.getElementById(id);
            return [el?.offsetHeight ?? 0, el?.getBoundingClientRect().top ?? 0];
          }),
        ids,
      );
      for (const [h] of tops) expect(h).toBeGreaterThan(0);
      const ys = tops.map(([, y]) => y);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));

      const y = (q) =>
        page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top, q);
      if (viewport.width >= 1440) {
        // PC: 目次は左の面の中の縦の一覧（項目が縦に並ぶ）
        await expect(page.locator(".racer-pc__rail nav.racer-toc")).toBeVisible();
        const tops = await toc.locator("a").evaluateAll((as) => as.map((a) => a.getBoundingClientRect().top));
        expect(tops).toEqual([...tops].sort((a, b) => a - b));
        expect(new Set(tops.map(Math.round)).size).toBe(tops.length);
      } else {
        expect(await y("nav.racer-toc")).toBeGreaterThan(await y('[data-testid="racer-summary"]'));
      }
    });

    test(viewport.width >= 1440
      ? "目次は左の面の中、押すと節の頭がヘッダーの下に出る。#st-trend へ移っても見出しがヘッダーの下に出る"
      : "押すと節の頭が目次の下に出て、目次はヘッダーの下に貼り付く。#st-trend へ移っても見出しが目次の下に出る", async ({
      page,
    }) => {
      await page.goto("/racer/4320");
      const toc = page.locator("nav.racer-toc");
      await expect(toc).toBeVisible({ timeout: 40000 });
      // 節は非同期に届き、目次の項目はそのたびに増える。ST の推移（成績・調子の中）が出て、目次に2つ以上の項目が
      // 揃うのを待ってから押す（本番のデータの E2E Live では届く前に読み、押す項目が0件のまま #st-trend が null で落ちていた。2026-11-25）
      await expect(page.locator(".racer-st-trend")).toBeVisible({ timeout: 40000 });
      await expect.poll(() => toc.locator("a").count(), { timeout: 40000 }).toBeGreaterThan(1);
      const hrefs = await toc
        .locator("a")
        .evaluateAll((as) => as.map((a) => a.getAttribute("href").slice(1)));
      if (viewport.width >= 1440) {
        for (const id of hrefs.slice(1)) {
          await toc.locator(`a[href="#${id}"]`).click();
          await expect
            .poll(() =>
              page.evaluate((target) => {
                const r = (q) => document.querySelector(q).getBoundingClientRect();
                const top = r(`#${target}`).top;
                const header = r(".app-header").bottom;
                return {
                  inRail: !!document.querySelector(`.racer-pc__rail nav.racer-toc a[href="#${target}"]`),
                  // 節の頭がヘッダーの下（ヘッダーの下から 80px 以内）に出る。最後の節はページの底で止まるので、頭がヘッダーの下に見えていればよい
                  belowHeader:
                    top >= header - 1 &&
                    (top <= header + 80 ||
                      (window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 1 && top < window.innerHeight)),
                  tocInView: r("nav.racer-toc").top >= header - 1 && r("nav.racer-toc").bottom <= window.innerHeight,
                };
              }, id),
            )
            .toEqual({ inRail: true, belowHeader: true, tocInView: true });
        }
        const stPc = await page.evaluate(() => {
          const el = document.querySelector(".racer-st-trend");
          if (!el) return null;
          el.scrollIntoView({ block: "start", behavior: "instant" });
          return {
            top: el.getBoundingClientRect().top,
            headerBottom: document.querySelector(".app-header").getBoundingClientRect().bottom,
          };
        });
        expect(stPc).not.toBeNull();
        expect(stPc.top).toBeGreaterThanOrEqual(stPc.headerBottom - 1);
        return;
      }
      for (const id of hrefs.slice(1)) {
        await toc.locator(`a[href="#${id}"]`).click();
        await expect
          .poll(() =>
            page.evaluate((target) => {
              const r = (q) => document.querySelector(q).getBoundingClientRect();
              return {
                stuck: Math.abs(r("nav.racer-toc").top - r(".app-header").bottom) <= 2,
                visible: r(`#${target}`).top >= r("nav.racer-toc").bottom - 1,
              };
            }, id),
          )
          .toEqual({ stuck: true, visible: true });
      }
      // #st-trend への移動（scrollIntoView・ハッシュ）でも、見出しが貼り付いた目次の下に出る
      const st = await page.evaluate(() => {
        const el = document.querySelector(".racer-st-trend");
        if (!el) return null;
        el.scrollIntoView({ block: "start", behavior: "instant" });
        return {
          top: el.getBoundingClientRect().top,
          tocBottom: document.querySelector("nav.racer-toc").getBoundingClientRect().bottom,
        };
      });
      expect(st).not.toBeNull();
      expect(st.top).toBeGreaterThanOrEqual(st.tocBottom - 1);
    });
  });
}
