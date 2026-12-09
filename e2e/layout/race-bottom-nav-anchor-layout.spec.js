// レース詳細の下の移動の帯は、AdSense の下のアンカー広告が出ている間はその上へ持ち上がって覆われず、消えたら下端へ戻る。
// 上のアンカーでは動かない（オーナー 2026-12-09。src/hooks/useAdAnchorOffset.js）
import { test, expect } from "../fixtures.js";

// 確定済みのレース（録画あり。e2e/layout/ad-slot-layout.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";

// AdSense のアンカーの ins に似せた物（属性 data-anchor-status と固定の位置）。手元では本物の広告は配信されない
function addAnchor(page, { edge, height }) {
  return page.evaluate(
    ({ edge, height }) => {
      const ins = document.createElement("ins");
      ins.className = "adsbygoogle test-anchor";
      ins.dataset.anchorStatus = "displayed";
      ins.style.cssText = `display:block;position:fixed;left:0;right:0;${edge}:0;height:${height}px;z-index:2147483647`;
      document.body.appendChild(ins);
    },
    { edge, height },
  );
}

const navBottomGap = (page) =>
  page.evaluate(() => Math.round(window.innerHeight - document.querySelector(".race-bottom-nav").getBoundingClientRect().bottom));

test.beforeEach(async ({ page }) => {
  test.skip(page.viewportSize().width > 768, "下の移動の帯は 768px 以下だけ");
  await page.goto(RACE);
  await expect(page.locator(".race-bottom-nav")).toBeVisible();
});

test("下のアンカーが出ると帯はその上へ持ち上がり、高さが変わると追い、消えると下端へ戻る", async ({ page }) => {
  expect(await navBottomGap(page)).toBe(0);
  await addAnchor(page, { edge: "bottom", height: 60 });
  await expect.poll(() => navBottomGap(page)).toBe(60);
  // 帯の押せる物はアンカーに覆われない
  const covered = await page.evaluate(() => {
    const btn = document.querySelector(".race-bottom-nav__btn").getBoundingClientRect();
    const ad = document.querySelector(".test-anchor").getBoundingClientRect();
    return btn.bottom > ad.top;
  });
  expect(covered).toBe(false);
  // 畳まれて低くなったら追う
  await page.evaluate(() => (document.querySelector(".test-anchor").style.height = "20px"));
  await expect.poll(() => navBottomGap(page)).toBe(20);
  await page.evaluate(() => document.querySelector(".test-anchor").remove());
  await expect.poll(() => navBottomGap(page)).toBe(0);
});

test("上のアンカーでは帯は動かない", async ({ page }) => {
  await addAnchor(page, { edge: "top", height: 60 });
  await page.waitForTimeout(300);
  expect(await navBottomGap(page)).toBe(0);
});
