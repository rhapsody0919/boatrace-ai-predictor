import { test, expect } from "./fixtures.js";
import { settled } from "./settled.js";

// BOA-881: PC のレース詳細の列の決まり（2026-10-16 オーナー承認の案A、docs/design/race-detail-pc-width）。
// 見出し・ヘッダー・タブ・本文・下の案内・思考アシストを、最大1200の1本の列にして画面の中央に置く。
// 列の幅は min(画面幅 − 48, 1200)、左端は (画面幅 − 列の幅) / 2。
// 1200px 以上は、幅を絞った中身（表 640〜720・1行1艇の棒）の右に注記や対のカードを置く2段（.race-split）。
// 以前（BOA-820）は最大1600のページの中で 全幅／1200／720 の3段を左端にそろえており、1920px で
// 右端が 904・1384・1736 と混ざって「PCで左に寄る」と見えた
const RACE = "/race/2026-10-09-20-09";

const TABS = [
  "基本情報",
  "龍神ソナー",
  "AI予想", // 2026-12-16 にタブ名のフラグを true にし、ja は「イン崩れ」から「AI予想」へ
  "今節",
  "直前情報",
  "枠別情報",
  "モーター",
  "オッズ",
  "結果",
];

const column = (vw) => {
  const width = Math.min(vw - 48, 1200);
  const left = (vw - width) / 2;
  return { left, right: left + width };
};

// pc-zero（2026-12-05 オーナー承認の骨組みと見本、BOA-881 の列を置き換え）: 1440px 以上のレース詳細は、
// ページの列 min(画面幅 − 80, 1472) を画面の中央に置き、その左 248px＋間 24px が出走6艇の面、残り（1088〜1200）が本文の列。
// ヘッダー・パンくずはページの列、タブ・本文・下の案内は本文の列にそろう。1439px 以下は上の column のまま。
// 1800px 以上（pc-zero 2/5）は右に「レースの今」の面 320px＋間 24px が付き、ページの列は min(画面幅 − 80, 1816)。
// 本文の列は同じく 1088〜1200（1920px で 1200）
const racePage = (vw) => {
  if (vw < 1440) return column(vw);
  const width = Math.min(vw - 80, vw >= 1800 ? 1816 : 1472);
  const left = (vw - width) / 2;
  return { left, right: left + width };
};
const raceBody = (vw) =>
  vw < 1440
    ? column(vw)
    : {
        left: racePage(vw).left + 248 + 24,
        right: racePage(vw).right - (vw >= 1800 ? 320 + 24 : 0),
      };

const rectOf = (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, width: r.width };
  }, selector);

const near = (actual, expected, label) =>
  expect(
    Math.abs(actual - expected),
    `${label}: ${actual} と ${expected}`,
  ).toBeLessThanOrEqual(1);

for (const width of [1280, 1440, 1920, 2560]) {
  test(`${width}px: ヘッダー・見出し・タブ・本文・下の案内が同じ列にそろい、タブを切り替えても動かない（BOA-881）`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await expect(page.locator(".race-tabs-btn").first()).toBeVisible({
      timeout: 30000,
    });
    const frame = racePage(width);
    const col = raceBody(width);

    // ヘッダー（ロゴ・メニュー）とパンくずはページの列
    near((await rectOf(page, ".app-header .logo")).left, frame.left, "ロゴの左端");
    near((await rectOf(page, ".app-header .nav")).right, frame.right, "メニューの右端");
    const crumb = await rectOf(page, ".breadcrumb");
    expect(crumb, ".breadcrumb がある").not.toBeNull();
    near(crumb.left, frame.left, ".breadcrumb の左端");
    near(crumb.right, frame.right, ".breadcrumb の右端");
    // タブの並び、思考アシストの入口、攻略ガイド、その他のレースは本文の列
    for (const sel of [
      ".race-tabs-bar",
      ".assist-entry-row",
      ".venue-guide-link",
      ".race-nav-card",
    ]) {
      const r = await rectOf(page, sel);
      expect(r, `${sel} がある`).not.toBeNull();
      near(r.right, col.right, `${sel} の右端`);
      // 1200〜1439px は思考アシストの入口をタブの上の帯の右端に置く（pc-zero、オーナー承認 2026-12-07）。
      // 左端は列の中（列の左端より右、右端より左）
      if (sel === ".assist-entry-row" && width < 1440) {
        expect(r.left, `${sel} の左端は列の左端より右`).toBeGreaterThan(col.left);
        expect(r.left, `${sel} の左端は列の中`).toBeLessThan(col.right);
      } else {
        near(r.left, col.left, `${sel} の左端`);
      }
    }

    // どのタブでも、中身の一番外の箱は列の左右の端と同じ
    for (const tab of TABS) {
      await page.locator(".race-tabs-btn", { hasText: tab }).first().click();
      await expect(page.locator(".race-tabs-panel > *").first()).toBeVisible({
        timeout: 30000,
      });
      // 読み込み中の箱から本体に差し替わる間（オッズ一覧で左端 0 が測れた）は測らず、落ち着いてから測る
      const r = await settled(() =>
        page.evaluate(() => {
          const el = document.querySelector(".race-tabs-panel > *");
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return b.width > 0 ? { left: b.left, right: b.right } : null;
        }),
      );
      expect(r, `${tab} の中身がある`).not.toBeNull();
      near(r.left, col.left, `${tab} の中身の左端`);
      near(r.right, col.right, `${tab} の中身の右端`);
    }

    // ページ全体は横スクロールしない
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });
}

for (const width of [1440, 1920]) {
  test(`${width}px: 2段は上端がそろい、左右のセルがカードの中身の両端に付く（BOA-881）`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await expect(page.locator(".race-tabs-btn").first()).toBeVisible({
      timeout: 30000,
    });
    // 基本情報（棒｜凡例）・今節（表｜注記）・結果（着順→隊形｜払戻→水面傾向の1段。列の中の並びは
    // e2e/layout/race-result-pc-stack-layout.spec.js が見る。オーナー承認 2026-12-07）。
    // 枠別情報は 1200px 以上で6艇表｜選んだ選手のカードの2列・下の3枚の3列に変えた（オーナー承認 2026-11-25）。
    // その並びは e2e/layout/ の枠別の PC の並びの試験が見る
    const expected = { 基本情報: 1, 今節: 1, 結果: 1 };
    for (const [tab, min] of Object.entries(expected)) {
      await page.locator(".race-tabs-btn", { hasText: tab }).first().click();
      const splits = page.locator(".race-tabs-panel .race-split");
      await expect
        .poll(() => splits.count(), { timeout: 30000, message: `${tab} の2段` })
        .toBeGreaterThanOrEqual(min);
      // 読み込みで高さが変わっても位置は変わらないが、中身がそろってから測る
      await page.waitForTimeout(1500);
      const cells = await splits.evaluateAll((els) =>
        els.map((el) => {
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const main = el.querySelector(":scope > .race-split__main");
          const side = el.querySelector(":scope > .race-split__side");
          const r = (e) => e && e.getBoundingClientRect();
          return {
            display: style.display,
            columns: style.gridTemplateColumns.split(" ").length,
            left: box.left,
            right: box.right,
            main: r(main) && { left: r(main).left, top: r(main).top },
            side: r(side) && {
              right: r(side).right,
              top: r(side).top,
              width: r(side).width,
            },
          };
        }),
      );
      for (const [i, c] of cells.entries()) {
        const label = `${tab} の2段 ${i + 1}`;
        expect(c.display, label).toBe("grid");
        if (c.columns < 2) continue; // 片方が空のときは1列（データが無いレース）
        near(c.main.left, c.left, `${label}: 左のセルの左端`);
        near(c.side.right, c.right, `${label}: 右のセルの右端`);
        near(c.main.top, c.side.top, `${label}: 左右のセルの上端`);
        expect(c.side.width, `${label}: 右のセルの幅`).toBeGreaterThanOrEqual(300);
      }
    }
  });
}

test("1199px: 2段は使わず、今の縦並びのまま（BOA-881）", async ({ page }) => {
  await page.setViewportSize({ width: 1199, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "今節" }).first().click();
  const split = page.locator(".race-tabs-panel .race-split").first();
  await expect(split).toBeAttached({ timeout: 30000 });
  await expect(split).toHaveCSS("display", "contents");
});

test("1280px: 6艇を列に並べる表は、1艇の列が150px以上（BOA-881）", async ({
  page,
}) => {
  // 列 1200 に入れても窮屈にならない（BOA-612 で 1600 に広げた判断の見直し。文字 15px が前提）
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const heads = page.locator(".drt-table .drt-boat-th");
  await expect(heads).toHaveCount(6, { timeout: 30000 });
  // 読み込みで表が作り直される間は測らず、落ち着いてから測る（判定の 150px・はみ出し 1px はそのまま）
  const m = await settled(() =>
    page.evaluate(() => {
      const ths = [...document.querySelectorAll(".drt-table .drt-boat-th")];
      const wrapper = document.querySelector(".drt-table-wrapper");
      if (ths.length !== 6 || !wrapper) return null;
      return {
        widths: ths.map((el) => el.getBoundingClientRect().width),
        overflow: wrapper.scrollWidth - wrapper.clientWidth,
      };
    }),
  );
  expect(m, "6艇の表がある").not.toBeNull();
  for (const w of m.widths) expect(w).toBeGreaterThanOrEqual(150);
  expect(m.overflow).toBeLessThanOrEqual(1);
});

for (const width of [1440, 1920]) {
  test(`${width}px: 思考アシストの本体・切り替えの帯・ヘッダーは、レース詳細と同じ列（BOA-881）`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${RACE}/assist`);
    await expect(page.locator(".ta-page").first()).toBeVisible({
      timeout: 30000,
    });
    // 1440px 以上はレース詳細のページの列（pc-zero）にそろえる（思考アシストの PC 案A 2/2、オーナー 2026-12-09）
    const col = racePage(width);
    const ta = await rectOf(page, ".ta-page");
    near(ta.left, col.left, "思考アシストの左端");
    near(ta.right, col.right, "思考アシストの右端");
    near(
      (await rectOf(page, ".assist-view-switch__seg")).left,
      col.left,
      "切り替えの帯の左端",
    );
    near((await rectOf(page, ".app-header .logo")).left, col.left, "ロゴの左端");
    near((await rectOf(page, ".app-header .nav")).right, col.right, "メニューの右端");
  });
}

for (const width of [375, 1024, 1440, 1920]) {
  test(`${width}px: 枠別情報の表はPCで最大720、カード内の左端を保つ（BOA-827）`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page
      .locator(".race-tabs-btn", { hasText: "枠別情報" })
      .first()
      .click();
    const table = page.locator(".rwit-today-table").first();
    await expect(table).toBeVisible({ timeout: 30000 });
    // 表は読み込みの再描画で作り直されることがある。要素を握らず、毎回引き直して落ち着いてから測る
    const geometry = await settled(() =>
      page.evaluate(() => {
      const el = document.querySelector(".rwit-today-table");
      const card = el?.closest(".rwit-card");
      if (!el || !card) return null;
      const style = getComputedStyle(card);
      const box = card.getBoundingClientRect();
      const tableBox = el.getBoundingClientRect();
      // 767px以下は既存の規則で表をカードの枠の内側まで広げる。
      const mobile = window.innerWidth <= 767;
      const insetLeft =
        parseFloat(style.borderLeftWidth) +
        (mobile ? 0 : parseFloat(style.paddingLeft));
      const insetRight =
        parseFloat(style.borderRightWidth) +
        (mobile ? 0 : parseFloat(style.paddingRight));
      const main = el.closest(".race-split__main");
      const detail = card.closest(".rwit-detail")?.getBoundingClientRect();
      return {
        detailLeft: detail?.left ?? null,
        detailRight: detail?.right ?? null,
        left: tableBox.left,
        width: tableBox.width,
        cardLeft: box.left,
        cardWidth: box.width,
        contentLeft: box.left + insetLeft,
        contentWidth: box.width - insetLeft - insetRight,
        // 1200px 以上は2段の左のセルの中
        mainWidth:
          main && getComputedStyle(main).display !== "contents"
            ? main.getBoundingClientRect().width
            : null,
      };
    }),
    );
    expect(geometry, "枠別情報の表がカードの中にある").not.toBeNull();
    near(geometry.left, geometry.contentLeft, "表の左端");
    const room = geometry.mainWidth ?? geometry.contentWidth;
    const expectedWidth = width >= 1025 ? Math.min(720, room) : room;
    near(geometry.width, expectedWidth, "表の幅");
    if (width >= 1440) {
      // 1200px 以上は、選んだ選手のカード（列の右半分）の中（オーナー承認 2026-11-25。BOA-881 の列いっぱいから変えた）。
      // 1440px 以上の列は本文の列（pc-zero）
      const col = raceBody(width);
      expect(geometry.detailLeft, "選んだ選手のカードがある").not.toBeNull();
      near(geometry.detailRight, col.right, "選んだ選手のカードの右端");
      expect(geometry.detailLeft, "選んだ選手のカードは列の右半分").toBeGreaterThan(
        (col.left + col.right) / 2 - 1,
      );
      expect(geometry.cardLeft, "表のカードは選んだ選手のカードの中").toBeGreaterThanOrEqual(
        geometry.detailLeft,
      );
    }
  });
}

for (const width of [1440, 1920]) {
  test(`${width}px: イン崩れは列の左端から始まり、列の右端を超えない。共有ボタンも左端（BOA-820・BOA-881）`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="aiPrediction"]').click();
    const tab = page
      .locator(".in-caution-tab")
      .first();
    await expect(tab).toBeVisible({ timeout: 30000 });
    // 1440px 以上の列は本文の列（pc-zero）
    const colLeft = raceBody(width).left;
    near((await tab.boundingBox()).x, colLeft, "イン崩れの左端");
    // 旧の「節は720まで」は展開予測の1列のリスト（決まり手と確率が離れすぎない、BOA-619）の決まり。
    // 公開（BOA-822、2026-11-27）の後の注意度のカードは承認モックどおり PC で2段組なので、列の中に収まることを見る
    const rights = await tab
      .locator(":scope > *")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
    for (const r of rights) expect(r).toBeLessThanOrEqual(raceBody(width).right + 1);
    // 中の見出しは左そろえ
    const title = tab.locator(".result-verify-title").first();
    if (await title.count()) {
      await expect(title).toHaveCSS("text-align", "left");
    }
    // 共有ボタンも左端に（全タブ共通の部品）
    const share = page.locator(".social-share-buttons").first();
    if (await share.count()) {
      const first = await share
        .locator("> *")
        .first()
        .evaluate((el) => el.getBoundingClientRect().left);
      near(first, colLeft, "共有ボタンの左端");
    }
  });
}

test("1440px: タブの説明文の行は最大720（枠別情報）", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).first().click();
  const note = page.locator(".rwit-note").first();
  await expect(note).toBeVisible({ timeout: 30000 });
  expect((await note.boundingBox()).width).toBeLessThanOrEqual(720);
});

test("「?」は見た目16pxのまま、押せる範囲は24×24", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const btn = page.locator(".drt-table .term-hint__button").first();
  await expect(btn).toBeVisible({ timeout: 30000 });
  await btn.scrollIntoViewIfNeeded();
  const b = await btn.boundingBox();
  expect(Math.round(b.width)).toBeLessThanOrEqual(18);
  // ボタンの外側 3px の点（見た目の外、押せる範囲の内）を押しても「?」が反応する。
  // 位置の取得と判定を同じ瞬間に行う（読み込み中に行がずれると、別々に取った座標が外れる）
  const hit = await btn.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.right + 3, r.top + r.height / 2);
    return at?.closest(".term-hint__button") === el;
  });
  expect(hit).toBe(true);
});
