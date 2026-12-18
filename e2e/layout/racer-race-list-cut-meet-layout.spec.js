// 選手ページ（/racer/4320）のレース一覧: ページの境で切れた節にも節の成績が出て、その母数は節の全部の走数
// （取りまとめの決定 2026-12-18。数えるのは src/pure/runMeetSummary.js の meetStats）。1024px 以上だけ。
import { test, expect } from "../fixtures.js";

test.setTimeout(300000);

test("ページで切れた節にも要約が出て、母数は節の全走数。切れ目の前後のページで同じ値", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/racer/4320", { waitUntil: "domcontentloaded", timeout: 120000 });
  const list = page.locator(".racer-vc-race-list");
  await expect(list.locator("tr.rrt-group").first()).toBeVisible({ timeout: 90000 });
  const pages = [];
  for (let p = 0; p < 6; p++) {
    pages.push(
      await list.evaluate((root) =>
        [...root.querySelectorAll("tr.rrt-group")].map((tr) => ({
          title: tr.querySelector(".rrt-name")?.textContent ?? "",
          items: tr.querySelectorAll(".rrt-sum-item").length,
          cont: Boolean(tr.querySelector(".rrt-sum-cont")),
          text: tr.querySelector(".rrt-sum")?.textContent ?? "",
          rows: (() => {
            let n = 0;
            for (let e = tr.nextElementSibling; e && !e.classList.contains("rrt-group"); e = e.nextElementSibling) n++;
            return n;
          })(),
        })),
      ),
    );
    const next = list.locator(".racer-vc-pager button", { hasText: "次へ" });
    if (!(await next.isEnabled())) break;
    await next.click();
  }
  const cuts = pages.flatMap((groups, p) => groups.map((g) => ({ ...g, p })).filter((g) => g.cont));
  expect(cuts.length, "6ページ分の中にページで切れた節がある").toBeGreaterThan(0);
  for (const g of cuts) {
    expect(g.items, `p${g.p + 1} ${g.title}: 切れた節にも要約の数字4つ`).toBe(4);
    const n = Number(g.text.match(/(\d+)走中1着/)?.[1]);
    const total = Number(g.text.match(/全(\d+)走/)?.[1]);
    expect(n, `p${g.p + 1} ${g.title}: 母数は表に出ている${g.rows}走ではなく節の全走数`).toBe(total);
    expect(total, "切れた節の全走数は、そのページの行数より多い").toBeGreaterThan(g.rows);
  }
  // 同じ節が前後のページにまたがるとき、要約の数字（続きの文を除く）が同じ
  const numbers = (t) => t.replace(/(この節の|前のページから).*$/, "");
  for (let p = 0; p + 1 < pages.length; p++) {
    const tail = pages[p].at(-1);
    const head = pages[p + 1][0];
    if (tail?.cont && head?.cont && tail.title === head.title) {
      expect(numbers(head.text), `p${p + 1}とp${p + 2}の${head.title}は同じ成績`).toBe(numbers(tail.text));
    }
  }
});
