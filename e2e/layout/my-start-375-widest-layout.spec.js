// /my のスタート部品の表は、375px で最も広い値（出遅率 48.3%・29.2% 等、本番 2026-12-22 で6艇目が切れた）でも枠に収まる。録画に頼らず、表の数字を最も広い字の並びに差し替えて測る
import { test, expect } from "../fixtures.js";

test("/my のスタート: 375px で最も広い値でも表が枠に収まり、6艇目まで見える", async ({ page }) => {
  test.skip(page.viewportSize().width !== 375, "375px の決まり");
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.before.start" }] }));
  });
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const table = page.getByTestId("my-race-before-start").locator(".drt-table");
  await expect(table).toBeVisible({ timeout: 30000 });
  const m = await table.evaluate((t) => {
    // 行名の列以外の数字を、本番で最も広かった字の並び（出遅率 48.3%）に差し替える
    for (const tr of t.tBodies[0].rows) for (const c of [...tr.cells].slice(1)) if (c.children.length === 0) c.textContent = "48.3%";
    const wrap = t.parentElement;
    const head = [...t.rows[0].cells];
    const cols = head.map((c) => Math.round(c.getBoundingClientRect().width));
    const labels = [...t.tBodies[0].rows].map((r) => `${r.cells[0].innerText.replace(/\s+/g, " ")}|${Math.round(r.cells[0].getBoundingClientRect().width)}`).join(" ; ");
    const last = head[head.length - 1];
    return { cols, labels, table: Math.round(t.getBoundingClientRect().width), visible: wrap.clientWidth, over: Math.round(last.getBoundingClientRect().right - wrap.getBoundingClientRect().right) };
  });
  expect(m.table, `表 ${JSON.stringify(m)} は枠に収まる`).toBeLessThanOrEqual(m.visible);
  expect(m.over, "6艇目の右端が枠の外へ出ない").toBeLessThanOrEqual(0);
});
