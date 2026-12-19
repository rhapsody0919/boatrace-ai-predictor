// 広告の枠はページ・本文の終わりにだけ、高さ 250px（1024px 以上は 336×280 を2つ）を先に取って出し、同意の無い端末と下の移動の帯の裏には出さない
// （オーナー 2026-12-06「日和の型」。src/components/AdSlot.jsx）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-29-16-12";
const BLOG = "/blog/10000-races-analysis";

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  test("レース詳細: 移動の節の後に 300×250（1024px 以上は 336×280 を2つ）の枠を先に取る", async ({ page }) => {
    await page.goto(RACE);
    await expect(page.locator(".race-nav-card")).toBeVisible();
    // 1800px 以上は右の列にも枠（raceSide）があるので、一番下の枠（raceEnd）を番号で数える。
    // ページ全体の枠の数は e2e/layout/race-detail-side-ad-layout.spec.js が幅ごとに見る
    const slot = page.locator('.ad-slot ins.adsbygoogle[data-ad-slot="5430153476"]');
    const wide = page.viewportSize().width >= 1024;
    await expect(slot).toHaveCount(wide ? 2 : 1);
    // タブの中身が後から読み込まれてページが伸びるので、枠と移動の節を同じ時点で測る（別々に測ると間に伸びる）
    await expect
      .poll(() =>
        page.evaluate(() => {
          const s = document
            .querySelector('.ad-slot ins.adsbygoogle[data-ad-slot="5430153476"]')
            .getBoundingClientRect();
          const nav = document.querySelector(".race-nav-card").getBoundingClientRect();
          return { w: s.width, h: s.height, afterNav: s.top >= nav.bottom };
        }),
      )
      .toEqual({ w: wide ? 336 : 300, h: wide ? 280 : 250, afterNav: true });
  });

  test("レース詳細: 一番下まで送っても枠は下の移動の帯に隠れない", async ({ page }) => {
    const width = page.viewportSize().width;
    test.skip(width > 768, "下の移動の帯は 768px 以下だけ");
    await page.goto(RACE);
    // 途中の細いバナー（raceMid）もあるので、一番下の枠（raceEnd）を番号で見る
    await expect(page.locator('.ad-slot ins.adsbygoogle[data-ad-slot="5430153476"]').first()).toBeAttached();
    await expect(page.locator(".race-bottom-nav")).toBeVisible();
    // 送った後に中身が伸びても一番下で測れるよう、送ると測るを同じ時点で行い、そろうまで繰り返す
    await expect
      .poll(() =>
        page.evaluate(() => {
          window.scrollTo(0, document.documentElement.scrollHeight);
          const slot = document
            .querySelector('.ad-slot ins.adsbygoogle[data-ad-slot="5430153476"]')
            .getBoundingClientRect();
          const nav = document.querySelector(".race-bottom-nav").getBoundingClientRect();
          return slot.bottom <= nav.top;
        }),
      )
      .toBe(true);
  });

  test("記事: 本文と関連記事の後（案内の前）に枠を置き、本文の途中には置かない @blog", async ({ page }) => {
    await page.goto(BLOG);
    const article = page.locator("article.blog-post-content");
    await expect(article).toBeVisible();
    const slot = page.locator(".ad-slot ins.adsbygoogle");
    const wide = page.viewportSize().width >= 1024;
    await expect(slot).toHaveCount(wide ? 2 : 1);
    await expect(slot.first()).toHaveAttribute("data-ad-slot", "5492511463");
    await expect(article.locator(".ad-slot")).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const r = (sel) => document.querySelector(sel).getBoundingClientRect();
          const s = r(".ad-slot ins.adsbygoogle"); // 2つ並べのときは1つ目（上端・高さは2つとも同じ）
          return {
            h: s.height,
            afterArticle: s.top >= r("article.blog-post-content").bottom,
            afterRelated: s.top >= r(".related-posts").bottom,
            beforeCta: s.bottom <= r(".post-cta").top,
          };
        }),
      )
      .toEqual({ h: wide ? 280 : 250, afterArticle: true, afterRelated: true, beforeCta: true });
  });
});

test("同意していない端末には枠を描かない（空きの 250px も取らない） @blog", async ({ page }) => {
  await page.goto(RACE);
  await expect(page.locator(".race-nav-card")).toBeVisible();
  await expect(page.locator(".ad-slot")).toHaveCount(0);
  await page.goto(BLOG);
  await expect(page.locator("article.blog-post-content")).toBeVisible();
  await expect(page.locator(".ad-slot")).toHaveCount(0);
});
