// 広告の枠の大きさは ins の style 属性に書き（外部の CSS で決めるのは AdSense が正式にサポートしない）、描かれた大きさと一致する
// （support.google.com/adsense/answer/9183363。src/components/AdSlot.jsx）
import { test, expect } from "../fixtures.js";

// 枠のあるページと、枠より先に出る中身
const PAGES = [
  ["/race/2026-09-29-16-12", ".race-nav-card"],
  ["/", ".home-ai-intro"],
  ["/venue/2", ".race-grid"],
  ["/today", ".digest-grid"],
  ["/blog/10000-races-analysis", "article.blog-post-content"],
];

test.use({ cookieConsent: "accepted" });

for (const [path, ready] of PAGES) {
  // 記事の試験には @blog の印（記事だけの PR の軽い組でも流す。scripts/maintenance/check-e2e-blog-tags.js）
  const tag = path.startsWith("/blog/") ? " @blog" : "";
  test(`${path}: どの枠も style 属性の幅・高さで描かれる${tag}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeAttached();
    await expect(page.locator(".ad-slot ins.adsbygoogle").first()).toBeAttached();
    const vw = page.viewportSize().width;
    const bannerSize = ["320px", "50px"]; // 1024px 以上の細いバナーの置き場（raceMid）は 336×280 の2つ並び（.ad-slot--banner-pair）
    // 本文の途中の枠（.ad-slot--mid）と一番下の枠（.ad-slot--end-pair、2つ並べのとき）は 1024px 以上で 336×280（2つ並べ）、それ未満は 300×250
    const midSize = vw >= 1024 ? ["336px", "280px"] : ["300px", "250px"];
    // 枠ごとに [style の幅・高さ, 描かれた幅・高さ, 期待] をそろえ、全部が期待と一致するまで待つ
    await expect
      .poll(() =>
        page.evaluate(({ bannerSize, midSize }) => {
          return [...document.querySelectorAll(".ad-slot ins.adsbygoogle")].map((el) => {
            const r = el.getBoundingClientRect();
            const box = el.closest(".ad-slot");
            const want = box.classList.contains("ad-slot--banner-pair") ? midSize : box.classList.contains("ad-slot--banner") ? bannerSize : box.classList.contains("ad-slot--mid") || box.classList.contains("ad-slot--end-pair") ? midSize : ["300px", "250px"];
            const style = [el.style.width, el.style.height];
            const drawn = [`${r.width}px`, `${r.height}px`];
            return style.join() === want.join() && drawn.join() === want.join();
          });
        }, { bannerSize, midSize }),
      )
      .not.toContain(false);
  });
}
