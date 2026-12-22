// /my マイボードの PC: 右下に固定の「ご意見」ボタンが、1440〜1680px の画面で本文の右端（a・button・数字のセル）に重ならないこと
// （取りまとめの決定 12/18: ボタンは動かさず、本文の右に余白を取る）。1920px は #5130 の my-dashboard-pc-wide-layout.spec.js が見る
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const KEY = "boatai-user:layout:my";
const CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.favoriteRuns", "my.formRanking", "my.favoriteVenuesToday"];
const racer = (id) => ({ card: "racer.courseStats", params: { racerId: id } });
const ITEMS = [...CARDS.map((card) => ({ card })), ...[4320, 4444, 3941, 4166].map(racer)];
const WIDTHS = [1440, 1536, 1600, 1680];

// 幅は spec の中で決めるので、layout の組のうち1つだけで回す
test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "layout-desktop", viewportSkipReason("幅は spec の中で決める。layout-desktop の1組だけで見る"));
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
  }, { KEY, items: ITEMS });
});

for (const width of WIDTHS) {
  test(`マイボード PC: ${width}px で「ご意見」ボタンが本文の a・button・数字と重ならず、横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/my", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".my-part").first()).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".site-fb-btn")).toBeVisible();
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; ; y += 400) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      // 矩形は1回の evaluate で測る（ボタンと本文の要素を同じ時点で比べる）
      const { hits, overflow } = await page.evaluate(() => {
        const b = document.querySelector(".site-fb-btn").getBoundingClientRect();
        const hits = [...document.querySelectorAll("main a, main button, .my-part *")]
          .filter((el) => el.matches("a, button") || (el.children.length === 0 && /\d/.test(el.textContent || "")))
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
          .map(({ el, r }) => `${el.tagName}.${el.className} 右端 ${Math.round(r.right)} / ボタン左端 ${Math.round(b.left)}`);
        return { hits, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(hits, `scrollY=${y} でご意見ボタンと重なる要素`).toEqual([]);
      expect(overflow, "ページの横スクロール").toBeLessThanOrEqual(0);
      if (y >= height) break;
    }
  });
}
