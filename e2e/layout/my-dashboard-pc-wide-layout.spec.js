// /my マイボードの PC の外枠。1200px 以上は max-width: min(max(1440px, 画面−240px), 1816px)。
// 1440px は今のまま（1440）、1920px は 1680px。左右に 120px 残すのは、右下に固定の「ご意見」ボタンが本文の右端に重ならないため
// （取りまとめの判断 12/18）。ボタンの矩形と本文の a・button が、画面を下まで送ったどの位置でも重ならないことも見る
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const KEY = "boatai-user:layout:my";
const CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.favoriteRuns", "my.formRanking", "my.favoriteVenuesToday"];
const racer = (id) => ({ card: "racer.courseStats", params: { racerId: id } });
const ITEMS = [...CARDS.map((card) => ({ card })), ...[4320, 4444, 3941, 4166].map(racer)];

// 1440px の外枠は広げない。値は変更前の master で測った
const FRAME = [
  { width: 1440, frame: 1440 },
  { width: 1920, frame: 1680 },
];

// 幅は spec の中で決めるので、5つの layout の組のうち1つだけで回す（組ごとの viewport は使わない）
// 第1引数は fixtures の分割代入でないと Playwright が読み込みで落ちるので、引数なしで test.info() を使う
test.beforeEach(() => {
  test.skip(test.info().project.name !== "layout-desktop", viewportSkipReason("幅は spec の中で決める。layout-desktop の1組だけで見る"));
});

async function openMy(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
  }, { KEY, items: ITEMS });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".my-part").first()).toBeVisible();
}

for (const { width, frame } of FRAME) {
  test(`マイボード PC: ${width}px の外枠は ${frame}px で横にはみ出さない`, async ({ page }) => {
    await openMy(page, width);
    const { w, overflow } = await page.evaluate(() => ({
      w: document.querySelector(".my-dashboard").getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(Math.abs(w - frame), `外枠の幅 ${w}`).toBeLessThanOrEqual(2);
    expect(overflow, "ページの横スクロール").toBeLessThanOrEqual(0);
  });
}

test("マイボード PC: 1920px で「ご意見」ボタンが本文の a・button と重ならない", async ({ page }) => {
  await openMy(page, 1920);
  const fb = page.locator(".site-fb-btn");
  await expect(fb).toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; ; y += 400) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    const hits = await page.evaluate(() => {
      const b = document.querySelector(".site-fb-btn").getBoundingClientRect();
      return [...document.querySelectorAll("main a, main button")]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
        .map(({ el }) => `${el.tagName}.${el.className}`);
    });
    expect(hits, `scrollY=${y} でご意見ボタンと重なる要素`).toEqual([]);
    if (y >= height) break;
  }
});
