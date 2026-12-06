// 広告の枠はページ・本文の終わりにだけ、高さ 250px を先に取って出し、同意の無い端末と下の移動の帯の裏には出さない
// （オーナー 2026-12-06「日和の型」。src/components/AdSlot.jsx）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-29-16-12";
const BLOG = "/blog/10000-races-analysis";

const box = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY, height: r.height, width: r.width };
});

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  test("レース詳細: 移動の節の後に 300×250 の枠を先に取る", async ({ page }) => {
    await page.goto(RACE);
    const nav = page.locator(".race-nav-card");
    await expect(nav).toBeVisible();
    const slot = page.locator(".ad-slot ins.adsbygoogle");
    await expect(slot).toHaveCount(1);
    await expect(slot).toHaveAttribute("data-ad-slot", "5430153476");
    const s = await box(slot);
    expect(s.height).toBe(250);
    expect(s.width).toBe(300);
    expect(s.top).toBeGreaterThanOrEqual((await box(nav)).bottom);
  });

  test("レース詳細: 一番下まで送っても枠は下の移動の帯に隠れない", async ({ page }) => {
    const width = page.viewportSize().width;
    test.skip(width > 768, "下の移動の帯は 768px 以下だけ");
    await page.goto(RACE);
    const slot = page.locator(".ad-slot ins.adsbygoogle");
    await expect(slot).toHaveCount(1);
    await expect(page.locator(".race-bottom-nav")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const [slotBottom, navTop] = await Promise.all([
      slot.evaluate((el) => el.getBoundingClientRect().bottom),
      page.locator(".race-bottom-nav").evaluate((el) => el.getBoundingClientRect().top),
    ]);
    expect(slotBottom).toBeLessThanOrEqual(navTop);
  });

  test("記事: 本文と関連記事の後（案内の前）に枠を置き、本文の途中には置かない", async ({ page }) => {
    await page.goto(BLOG);
    const article = page.locator("article.blog-post-content");
    await expect(article).toBeVisible();
    const slot = page.locator(".ad-slot ins.adsbygoogle");
    await expect(slot).toHaveCount(1);
    await expect(slot).toHaveAttribute("data-ad-slot", "5492511463");
    await expect(article.locator(".ad-slot")).toHaveCount(0);
    const s = await box(slot);
    expect(s.height).toBe(250);
    expect(s.top).toBeGreaterThanOrEqual((await box(article)).bottom);
    expect(s.top).toBeGreaterThanOrEqual((await box(page.locator(".related-posts"))).bottom);
    expect(s.bottom).toBeLessThanOrEqual((await box(page.locator(".post-cta"))).top);
  });
});

test("同意していない端末には枠を描かない（空きの 250px も取らない）", async ({ page }) => {
  await page.goto(RACE);
  await expect(page.locator(".race-nav-card")).toBeVisible();
  await expect(page.locator(".ad-slot")).toHaveCount(0);
  await page.goto(BLOG);
  await expect(page.locator("article.blog-post-content")).toBeVisible();
  await expect(page.locator(".ad-slot")).toHaveCount(0);
});
