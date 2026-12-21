// レース詳細のタブ（2026-12-01 オーナーの決め「タブを2段で全部見せる」、visual-designer の案）。
// 767px 以下は2段（確定後の10は 5＋5。会場タブを足した 2026-12-15 から）、768px 以上は1段。どのタブも横に送らずに画面の中にあり、押せる高さ（44px 以上）で、
// 名前が枠からはみ出さない。以前は横1列で、390px で見えるのは4つだけだった（モーター・オッズが画面の外）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-10-09-20-09"; // 確定済み（結果タブまで10）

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
  expect(m.items.length).toBe(10);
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

// 1つの幅だけ見ると、字や余白の線の境目（360px 等）の割れを取り逃がす（ファン評価 #4004・#4008）。狭い幅を順に見る
// 試験名は #4004 のまま（判定器が名前の付け替えを「消えた」と見る）。中身は 320px だけでなく 320〜414px を順に見る
test("320px でも、タブの名前が語の途中で割れず1行に収まる（ファン評価 #4004）", async ({ page }) => {
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-tabs-btn").last()).toHaveText("結果", { timeout: 30000 });
  for (const width of [320, 340, 360, 361, 375, 390, 414]) {
    await page.setViewportSize({ width, height: 800 });
    // 主の名前と2行目（龍神ソナーの「類似レース」等、導線の直し 2026-12）を別々に数え、どちらも1行。
    // 読み上げだけの字（.race-tabs-sr-only）は見た目に無いので数えない
    const lines = await page.locator(".race-tabs-btn").evaluateAll((els) =>
      els.flatMap((el) => {
        const parts = el.querySelector(".race-tabs-btn-main")
          ? [...el.querySelectorAll(".race-tabs-btn-main, .race-tabs-btn-sub")]
          : [el];
        return parts.map((part) => {
          const tops = new Set();
          const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (node.parentElement.closest(".race-tabs-sr-only") || !node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) tops.add(Math.round(r.top));
          }
          return { label: part.textContent.trim(), lines: tops.size };
        });
      }),
    );
    for (const l of lines) expect(l.lines, `${width}px: ${l.label} の行の数`).toBe(1);
  }
});

// 確定の前（9つ）と後（10）で列の数を5にそろえ、同じタブが段をまたいで動かない（オーナー 12/1、案A）。
// 2つのレースは e2e/race-detail-tabs.spec.js と同じ録画（片方は確定前の9つ、片方は確定後の10。題の「8つでも9つでも」は会場タブを足す前の数のまま。題を変えると guard-weakening が試験の消失とみなす）
for (const path of ["/race/2026-09-27-02-11", "/race/2026-09-21-02-05"]) {
  test(`767px 以下は、タブが8つでも9つでも5列で、1段目は同じ5つ。768px 以上は1段（${path}）`, async ({ page }) => {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const bar = page.locator(".race-tabs-bar");
    await expect(page.locator(".race-tabs-btn").first()).toBeVisible({ timeout: 30000 });
    await expect(bar).toHaveAttribute("data-cols", "5");
    const tops = await page.locator(".race-tabs-btn").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops.length).toBeGreaterThanOrEqual(8);
    if (page.viewportSize().width < 768) {
      expect(new Set(tops.slice(0, 5)).size, "1段目の5つ").toBe(1);
      expect(tops[5], "6つ目は2段目").toBeGreaterThan(tops[0]);
    } else {
      // 768px 以上は1段（列の数の変数は 767px 以下だけで効く）
      expect(new Set(tops).size, "1段").toBe(1);
    }
  });
}
