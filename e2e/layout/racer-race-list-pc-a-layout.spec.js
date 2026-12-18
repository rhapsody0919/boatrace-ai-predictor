// 選手ページ（/racer/4320）のレース一覧の PC 表示（src/components/race/RecentRunsTable*.jsx・.css、1024px 以上だけ。
// オーナー承認 2026-12-18 の案A）。節の要約は節の見出しの2段目（1段目は大会名）、「全体」は表の上、
// 表は幅いっぱいの固定幅の列。1024px 未満（375px）は今のまま。
// 位置の比べは1回の evaluate で測る（別々に測ると、その間の読み込みで表が動いた分が差に出る。#5137）
import { test, expect } from "../fixtures.js";

test.setTimeout(300000);

async function openList(page, width) {
  await page.setViewportSize({ width, height: width < 1024 ? 812 : 900 });
  // 幅だけ変えるときは読み込み直さない（同じ選手の画面の CSS の分岐だけを見る）
  if (!page.url().includes("/racer/4320")) await page.goto("/racer/4320", { waitUntil: "domcontentloaded", timeout: 120000 });
  const list = page.locator(".racer-vc-race-list");
  await expect(list.locator(".rrt-table")).toBeVisible({ timeout: 90000 });
  await expect(list.locator("tr.rrt-group").first()).toBeVisible();
  return list;
}

// 引き継ぎ: racer-list-meet-summary-layout.spec.js の「要約は1024px 以上だけ・1024px 未満では出さない」
test("節の要約と全体は1024px 以上だけ出る（375px では出ない）", async ({ page }) => {
  for (const width of [375, 1024, 1440, 1920]) {
    const list = await openList(page, width);
    const sums = list.locator(".rrt-sum");
    const all = list.locator(".rrt-all");
    expect(await sums.count(), `${width}px: 節の要約の数 = 節の数`).toBe(await list.locator("tr.rrt-group").count());
    for (const el of [...(await sums.all()), ...(await all.all())]) {
      if (width >= 1024) await expect(el, `${width}px で見える`).toBeVisible();
      else await expect(el, `${width}px では出さない`).toBeHidden();
    }
  }
});

// 引き継ぎ: 「要約は節の見出しにそろう」（上端がそろう → 節の見出し行の中の2段目に入り、大会名と左端がそろう）
test("節の要約は節の見出し行の2段目に、大会名と左端をそろえて入る", async ({ page }) => {
  for (const width of [1024, 1440, 1920]) {
    const list = await openList(page, width);
    const rows = await list.evaluate((root) =>
      [...root.querySelectorAll("tr.rrt-group")].map((tr) => {
        const r = (e) => e.getBoundingClientRect();
        const name = r(tr.querySelector(".rrt-name"));
        const sum = r(tr.querySelector(".rrt-sum"));
        const row = r(tr);
        return { nameLeft: name.left, nameBottom: name.bottom, sumLeft: sum.left, sumTop: sum.top, sumBottom: sum.bottom, rowTop: row.top, rowBottom: row.bottom };
      }),
    );
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((g, i) => {
      expect(Math.abs(g.sumLeft - g.nameLeft), `${width}px 節${i + 1}: 要約は大会名と左端がそろう`).toBeLessThan(2);
      expect(g.sumTop, `${width}px 節${i + 1}: 要約は大会名の下（2段目）`).toBeGreaterThanOrEqual(g.nameBottom - 1);
      expect(g.sumBottom, `${width}px 節${i + 1}: 要約は節の見出し行に収まる`).toBeLessThanOrEqual(g.rowBottom + 1);
      expect(g.sumTop, `${width}px 節${i + 1}: 要約は節の見出し行の中`).toBeGreaterThanOrEqual(g.rowTop - 1);
    });
  }
});

// 引き継ぎ: 「横にはみ出さない」
test("1024px 以上で、一覧も画面も横にはみ出さない", async ({ page }) => {
  for (const width of [1024, 1440, 1920]) {
    const list = await openList(page, width);
    const over = await list.evaluate((root) => ({
      wrap: root.querySelector(".rrt-wrap").scrollWidth - root.querySelector(".rrt-wrap").clientWidth,
      doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sumRight: Math.max(...[...root.querySelectorAll(".rrt-sum, .rrt-all")].map((e) => e.getBoundingClientRect().right)),
      cardRight: root.getBoundingClientRect().right,
    }));
    expect(over.wrap, `${width}px: 表の枠の横スクロール`).toBeLessThanOrEqual(1);
    expect(over.doc, `${width}px: 画面の横スクロール`).toBeLessThanOrEqual(1);
    expect(over.sumRight, `${width}px: 要約はカードの中`).toBeLessThanOrEqual(over.cardRight);
  }
});

// 案Aの新しい守り（表の右の列だった要約を外したことの裏）
test("要約は表の右の列ではなく、表は幅いっぱいで列は固定幅、配当は右揃え", async ({ page }) => {
  for (const width of [1024, 1440, 1920]) {
    const list = await openList(page, width);
    const m = await list.evaluate((root) => {
      const r = (e) => e.getBoundingClientRect();
      const wrap = r(root.querySelector(".rrt-wrap"));
      const table = r(root.querySelector(".rrt-table"));
      const ths = [...root.querySelectorAll(".rrt-table thead th")].map((e) => Math.round(r(e).width));
      const pay = root.querySelector(".rrt-row td.rrt-pc");
      return {
        sideCols: root.querySelectorAll("td.rrt-side, th.rrt-side").length,
        wrapW: wrap.width, tableW: table.width, ths,
        payAlign: getComputedStyle(pay).textAlign,
      };
    });
    expect(m.sideCols, `${width}px: 要約の列は無い`).toBe(0);
    expect(Math.abs(m.tableW - m.wrapW), `${width}px: 表は幅いっぱい`).toBeLessThanOrEqual(1);
    // 日付 96・枠番 72・進入 72・ST 120・配当 130（thead の7列: 日付・R・枠番・進入・ST・着順・配当）
    expect([m.ths[0], m.ths[2], m.ths[3], m.ths[4], m.ths[6]], `${width}px: 固定幅の列`).toEqual([96, 72, 72, 120, 130]);
    expect(m.payAlign, `${width}px: 配当は右揃え`).toBe("right");
  }
});

const readGroups = (list) =>
  list.evaluate((root) =>
    [...root.querySelectorAll("tr.rrt-group")].map((tr) => ({
      items: tr.querySelectorAll(".rrt-sum-item").length,
      cont: Boolean(tr.querySelector(".rrt-sum-cont")),
      ref: Boolean(tr.querySelector(".rrt-sum-ref")),
      thin: tr.querySelectorAll(".rrt-sum-item.is-thin").length,
      text: tr.querySelector(".rrt-sum").textContent,
    })),
  );

test("要約は数字4つと走数だけ。着順のチップも、表の下の注記も無い", async ({ page }) => {
  const list = await openList(page, 1440);
  expect(await list.locator(".rrt-sum-seq").count(), "着順のチップは外した").toBe(0);
  await expect(list.locator(".rrt-legend"), "表の下の注記は「?」へ畳んだ").toBeHidden();
  await expect(list.locator(".rrt-all .term-hint__button"), "全体の横の「?」").toBeVisible();
  // 6走未満の節（「参考値」の札）は1ページ目に無いことがあるので、先のページも数ページ見る
  const groups = [];
  for (let p = 0; p < 6; p++) {
    groups.push(...(await readGroups(list)).map((g, i) => ({ ...g, page: p, pageHead: i === 0 })));
    const next = list.locator(".racer-vc-pager button", { hasText: "次へ" });
    if (!(await next.isEnabled())) break;
    await next.click();
  }
  // ページで切れた節の続きの向き。2ページ目以降の先頭の節が切れているなら、前のページから続く（逆向きの「次のページ」だけを出さない）
  const heads = groups.filter((g) => g.pageHead && g.page > 0 && g.cont);
  for (const g of heads) expect(g.text, "2ページ目以降の先頭の切れた節は前のページから続く").toContain("前のページ");
  for (const g of groups) {
    if (g.cont) {
      expect(g.items, "ページで切れた節は要約を出さない").toBe(0);
      expect(g.text, "続きは次のページ（全N走）").toMatch(/全\d+走/);
    } else {
      expect(g.items, "要約は数字4つ").toBe(4);
      expect(g.text, "母数は「N走中1着k回」").toMatch(/\d+走中1着\d+回/);
      expect(g.text, "母数は「N走中3連対k回」").toMatch(/\d+走中3連対\d+回/);
      expect(g.ref, "6走未満の値がある節だけ「参考値」の札").toBe(g.thin > 0);
    }
  }
});

test("1440px 以上の要約まわりの字は14px、1024px では12px 以上", async ({ page }) => {
  for (const [width, min] of [[1024, 12], [1440, 14], [1920, 14]]) {
    const list = await openList(page, width);
    const sizes = await list.evaluate((root) =>
      [".rrt-sum small", ".rrt-sum em", ".rrt-sum-ref", ".rrt-sum-cont", ".rrt-all em", ".rrt-st-rank"].flatMap((sel) =>
        [...root.querySelectorAll(sel)].map((e) => ({ sel, px: parseFloat(getComputedStyle(e).fontSize) })),
      ),
    );
    for (const s of sizes) expect(s.px, `${width}px ${s.sel}`).toBeGreaterThanOrEqual(min);
  }
});

test("375px のレース一覧は今のまま（要約の列も帯の2段目も出ない、凡例は表の下）", async ({ page }) => {
  const list = await openList(page, 375);
  await expect(list.locator(".rrt-legend")).toBeVisible();
  const m = await list.evaluate((root) => ({
    wrap: root.querySelector(".rrt-wrap").scrollWidth - root.querySelector(".rrt-wrap").clientWidth,
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    pay: getComputedStyle(root.querySelector("thead th.rrt-pc")).display,
  }));
  expect(m.doc, "画面は横にはみ出さない").toBeLessThanOrEqual(1);
  expect(m.pay, "配当は PC だけ").toBe("none");
});

test("全体に母数（全N走）を出し、STの（ ）の意味は ST 列の見出しの「?」に入れる", async ({ page }) => {
  for (const width of [1024, 1440]) {
    const list = await openList(page, width);
    await expect(list.locator(".rrt-all-title"), `${width}px: 全体の母数`).toContainText(/全\d+走/);
    const hint = list.locator(".rrt-table thead th .term-hint__button");
    await expect(hint, `${width}px: ST 列の見出しの「?」`).toBeVisible();
    await hint.click();
    await expect(page.getByRole("note"), `${width}px: 「?」の中身は ST の（ ）の説明`).toContainText("6艇");
    await page.keyboard.press("Escape");
  }
  const narrow = await openList(page, 375);
  await expect(narrow.locator(".rrt-table thead th .term-hint__button"), "375px では「?」を出さず、表の下の凡例を出す").toBeHidden();
});
