// レース詳細のタブ（2026-12-01 オーナーの決め「タブを2段で全部見せる」、visual-designer の案）。
// 767px 以下は2段（確定後の9つは 5＋4）、768px 以上は1段。どのタブも横に送らずに画面の中にあり、押せる高さ（44px 以上）で、
// 名前が枠からはみ出さない。以前は横1列で、390px で見えるのは4つだけだった（モーター・オッズが画面の外）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-10-09-20-09"; // 確定済み（結果タブまで9つ）

test("レース詳細のタブが、767px 以下は2段・768px 以上は1段で、全部が画面の中にあり押せる高さ", async ({ page }) => {
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  const btns = page.locator(".race-tabs-btn");
  await expect(btns.last()).toHaveText("結果", { timeout: 30000 });
  const width = page.viewportSize().width;
  const m = await page.locator(".race-tabs-bar").evaluate((bar) => {
    const b = bar.getBoundingClientRect();
    const items = [...bar.querySelectorAll(".race-tabs-btn")].map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), left: r.left, right: r.right, height: r.height, over: el.scrollWidth - el.clientWidth };
    });
    return { left: b.left, right: b.right, scroll: bar.scrollWidth - bar.clientWidth, items };
  });
  expect(m.items.length).toBe(9);
  expect(m.scroll, "タブの並びが横に流れない").toBeLessThanOrEqual(1);
  for (const it of m.items) {
    expect(it.left).toBeGreaterThanOrEqual(m.left - 1);
    expect(it.right).toBeLessThanOrEqual(Math.min(m.right, width) + 1);
    expect(it.height).toBeGreaterThanOrEqual(44);
    expect(it.over, "名前が枠からはみ出さない").toBeLessThanOrEqual(1);
  }
  const rows = new Set(m.items.map((it) => it.top)).size;
  expect(rows, "段の数").toBe(width < 768 ? 2 : 1);
});

test("320px でも、タブの名前が語の途中で割れず1行に収まる（ファン評価 #4004）", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-tabs-btn").last()).toHaveText("結果", { timeout: 30000 });
  const lines = await page.locator(".race-tabs-btn").evaluateAll((els) =>
    els.map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      return { label: el.textContent.trim(), lines: tops.size };
    }),
  );
  for (const l of lines) expect(l.lines, `${l.label} の行の数`).toBe(1);
});
