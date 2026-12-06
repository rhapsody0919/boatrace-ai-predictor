// トップの会場の一覧（会場マップ）を、締切 → 注意度の入口 → 近道のすぐ後に出すこと（オーナー 2026-12-06 の B′）。
// 前は 375px の2回目以降で見出しが 2203px（画面2.7枚分）、初めての人で 2899px の下に在り、広告も入ってスクロールが面倒だった。
// 案内（紹介の帯・初めての方へ）・空のお気に入りの欄・グランプリの帯・注意度の一覧・本日のデータ一覧は会場の一覧の後。
// お気に入りに登録がある人は、その出走を会場の一覧の上に残す（ファン評価の条件）。幅は layout-* の project ごと
import { test, expect } from "../fixtures.js";
import { gotoAndSettle } from "./helpers.js";

const FAVORITES_KEY = "boatai-user:favorites:v1";

async function measure(page) {
  return page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top + scrollY, bottom: r.bottom + scrollY };
    };
    const title = document.querySelector(".home-venue-grid-title");
    const follows = (sel) => {
      const el = document.querySelector(sel);
      if (!el || !title) return null;
      return Boolean(title.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    };
    return {
      title: box(".home-venue-grid-title"),
      grid: box(".venue-grid"),
      above: {
        upcoming: follows(".upcoming-deadline"),
        caution: follows(".home-caution-entry"),
        shortcuts: follows(".daily-shortcuts"),
      },
      below: Object.fromEntries(
        [
          ".intro-banner",
          ".first-visit-guide-card",
          ".favorite-runs",
          ".gp-top-banner",
          ".volatility-highlights",
          ".home-digest-link",
        ].map((sel) => [sel, { follows: follows(sel), box: box(sel) }]),
      ),
    };
  });
}

for (const visit of ["repeat", "first"]) {
  test(`会場の一覧は近道のすぐ後、案内・お気に入りの空の欄より前（${visit}）`, async ({ page }) => {
    await page.addInitScript((v) => {
      if (v === "repeat") localStorage.setItem("boatai:visited-before", "true");
      else localStorage.removeItem("boatai:visited-before");
    }, visit);
    await gotoAndSettle(page, "/");
    await expect(page.locator(".venue-grid")).toBeVisible({ timeout: 30000 });
    const m = await measure(page);
    expect(m.title, "会場の一覧の見出し").not.toBeNull();
    // 締切・注意度の入口・近道は会場の一覧より前（DOM。オーナー 12/1・12/3 の置き場）
    for (const [name, follows] of Object.entries(m.above)) {
      if (follows !== null) expect(follows, `${name} は会場の一覧より前`).toBe(false);
    }
    const wide = page.viewportSize().width >= 1200;
    for (const [sel, { follows, box }] of Object.entries(m.below)) {
      if (follows === null) continue;
      expect(follows, `${sel} は会場の一覧より後（DOM）`).toBe(true);
      // 見た目も: 1199px 以下は見出しより下。1200px 以上は案内が右の列なので、
      // 全幅の物（空のお気に入り・グランプリの帯・注意度の一覧）だけ一覧の下
      if (!wide) expect(box.top, `${sel} は見出しより下`).toBeGreaterThan(m.title.top);
      else if (/favorite-runs|gp-top-banner|volatility/.test(sel))
        expect(box.top, `${sel} は一覧の下`).toBeGreaterThanOrEqual(m.grid.bottom);
    }
  });
}

test("お気に入りに登録がある人は、その欄を会場の一覧の上に残す", async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem("boatai:visited-before", "true");
    localStorage.setItem(key, JSON.stringify({ racers: [], venues: [1] }));
  }, FAVORITES_KEY);
  await gotoAndSettle(page, "/");
  await expect(page.locator(".venue-grid")).toBeVisible({ timeout: 30000 });
  const m = await measure(page);
  const fav = m.below[".favorite-runs"];
  expect(fav.follows, "お気に入りの欄が会場の一覧より前（DOM）").toBe(false);
  expect(fav.box.bottom).toBeLessThanOrEqual(m.title.top + 1);
});
