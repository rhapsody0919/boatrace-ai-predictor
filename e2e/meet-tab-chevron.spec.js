import { test, expect } from "./fixtures.js";

// 今節タブ「6艇の今節」の押せる行の右端の「›」の列（束15、オーナー決定 2026-12-02 案A）。
// 行を押すと下の詳細がその選手に変わる（既存の挙動）ことを、右端の独立した列の「›」で示す。
// 金の枠は前検のセルの中で閉じ、「›」の列には掛からない。375px で表がカードからはみ出さない。
const PATH = "/race/2026-09-25-01-07";

test("全ての行の右端に「›」の列があり、見出しの下線も続く。金の枠は「›」に掛からない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(PATH);
  await page.locator('.race-tabs-btn[data-tab-id="meet"]').click();
  const rows = page.locator(".rmt-compare tbody tr");
  await expect(rows).toHaveCount(6, { timeout: 30000 });
  await expect(page.locator(".rmt-compare tbody td.rmt-chev")).toHaveText(
    ["›", "›", "›", "›", "›", "›"],
  );
  // 見出し行にも同じ列（空）があり、列の数が本体の行と同じ
  await expect(page.locator(".rmt-compare thead td.rmt-chev")).toHaveCount(1);
  const counts = await page.evaluate(() => ({
    head: document.querySelector(".rmt-compare thead tr").children.length,
    body: [...document.querySelectorAll(".rmt-compare tbody tr")].map(
      (tr) => tr.children.length,
    ),
  }));
  for (const n of counts.body) expect(n).toBe(counts.head);
  // 金の枠（.ind-best）は前検などのセルで、「›」の列ではない
  await expect(page.locator(".rmt-compare td.rmt-chev.ind-best")).toHaveCount(0);
  // 「›」は読み上げない
  await expect(page.locator(".rmt-compare td.rmt-chev").first()).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  // 375px で表がカードの右からはみ出さず、ページも横に溢れない
  const m = await page.evaluate(() => {
    const card = document.querySelector(".rmt-compare").closest(".rmt-card");
    const lastChev = [...document.querySelectorAll(".rmt-compare td.rmt-chev")].pop();
    return {
      spill: lastChev.getBoundingClientRect().right - card.getBoundingClientRect().right,
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(m.spill).toBeLessThanOrEqual(1);
  expect(m.page).toBeLessThanOrEqual(1);
});

test("行を押すと下の詳細がその選手に変わる（「›」の列を足しても押せる）", async ({
  page,
}) => {
  await page.goto(PATH);
  await page.locator('.race-tabs-btn[data-tab-id="meet"]').click();
  const rows = page.locator(".rmt-compare tbody tr");
  await expect(rows).toHaveCount(6, { timeout: 30000 });
  const target = rows.nth(3);
  await target.locator("td.rmt-chev").click();
  await expect(target).toHaveClass(/is-current/);
});
