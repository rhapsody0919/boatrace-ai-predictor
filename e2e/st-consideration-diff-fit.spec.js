import { test, expect } from "./fixtures.js";

/**
 * ST考察の差の段（オーナー決定 12/2 案A を 12/15 に案Bへ改めた、原文「Bで進めて」）: ja は符号つきの数字だけ（+32.9・−1.6・+0.6・−0.2）で、単位（pt・回）は説明の行に1回、読み上げに付く（案D: 320px で単位をセルに入れると折れた）。
 * 375px で各セルの中に収まり（scrollWidth が clientWidth を超えない）、表がカードからはみ出さないこと、
 * 差の文字と読み上げ（aria-label）の形を、描いたカードで見る。
 */
test.use({ viewport: { width: 375, height: 812 } });

test("ST考察の差は符号つきの数字で、375px でセルとカードに収まる", async ({
  page,
}) => {
  await page.goto("/races/2026-08-11");
  await page.locator(".venue-grid-card--open").first().click();
  await page.locator(".race-card .predict-btn").first().click();
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const card = page.locator(".rsc-card");
  await card.waitFor({ state: "visible", timeout: 25000 });
  await expect(page.locator(".rsc-sub")).toHaveText(
    "値の下は同じコース・同じ級別の平均との差（安定率・出遅率はpt、抜出は回）、その下が平均",
  );

  const m = await page.evaluate(() => {
    const cardBox = document.querySelector(".rsc-card").getBoundingClientRect();
    const grid = document.querySelector(".rsc-grid");
    const wrap = document.querySelector(".rsc-grid-wrapper");
    const cells = [...document.querySelectorAll(".rsc-grid tbody td")];
    const diffs = [...document.querySelectorAll(".rsc-diff")].map((el) => ({
      text: el.textContent,
      label: el.getAttribute("aria-label"),
      row: [...el.closest("tbody").children].indexOf(el.closest("tr")),
      w: el.getBoundingClientRect().width,
    }));
    return {
      cardW: cardBox.width,
      gridW: grid.getBoundingClientRect().width,
      wrapScroll: wrap.scrollWidth,
      wrapClient: wrap.clientWidth,
      cellOverflow: cells.filter((c) => c.scrollWidth > c.clientWidth + 1)
        .length,
      cellMinW: Math.min(...cells.map((c) => c.getBoundingClientRect().width)),
      diffMaxW: Math.max(...diffs.map((d) => d.w)),
      diffs,
    };
  });
  console.log(
    `[st-diff-fit 375px] card=${m.cardW}px grid=${m.gridW}px wrapper scroll/client=${m.wrapScroll}/${m.wrapClient} ` +
      `セルのはみ出し=${m.cellOverflow} 最小セル幅=${m.cellMinW.toFixed(1)}px 差の最大幅=${m.diffMaxW.toFixed(1)}px`,
  );
  expect(m.diffs.length).toBeGreaterThan(0);
  expect(m.cellOverflow).toBe(0);
  expect(m.wrapScroll).toBeLessThanOrEqual(m.wrapClient + 1);
  expect(m.gridW).toBeLessThanOrEqual(m.cardW + 1);
  expect(m.diffMaxW).toBeLessThanOrEqual(m.cellMinW + 1);
  // 行: 2＝安定率（高・低）、3＝抜出（多・少）、4＝出遅率（高・低）
  // 符号つきの数字（オーナー決定 12/15 案B、320px で単位が折れて案D）。読み上げに単位が付く。差0.0は符号も読み上げも無い
  const word = { 2: ["pt高い", "pt低い"], 3: ["回多い", "回少ない"], 4: ["pt高い", "pt低い"] };
  for (const d of m.diffs) {
    expect(d.text).toMatch(/^([+−][0-9.]+|[0-9.]+)$/);
    if (/^[+−]/.test(d.text)) {
      const tail = word[d.row][d.text[0] === "+" ? 0 : 1];
      expect(d.label).toBe(`平均より${d.text.slice(1)}${tail}`);
    } else {
      expect(d.label).toBeNull();
    }
  }
});

/** 差の字（金の札を含む）が 320・375px で「32.9／高」と割れず1行（高さが行の高さ1つ分）で、セルからはみ出さないこと（#4126 のファン評価 P2） */
for (const width of [375, 320]) {
  test(`ST考察の差の字は ${width}px で1行に収まる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/races/2026-08-11");
    await page.locator(".venue-grid-card--open").first().click();
    await page.locator(".race-card .predict-btn").first().click();
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    await page.locator(".rsc-card").waitFor({ state: "visible", timeout: 25000 });
    // .rsc-card は統計の読み込み中も出る（「読み込み中」の札だけ）。表（.rsc-grid-wrapper）が出てから測る（本番データの E2E 47276327885 で 375px が null を読んだ。オーナー 2026-12-04）
    await page.locator(".rsc-grid-wrapper").waitFor({ state: "visible", timeout: 25000 });
    const m = await page.evaluate(() => {
      const diffs = [...document.querySelectorAll(".rsc-diff")].map((el) => {
        const r = el.getBoundingClientRect();
        const td = el.closest("td").getBoundingClientRect();
        return {
          text: el.textContent,
          h: r.height,
          line: parseFloat(getComputedStyle(el).lineHeight),
          over: Math.max(r.right - td.right, td.left - r.left),
          best: el.classList.contains("ind-best"),
        };
      });
      const wrap = document.querySelector(".rsc-grid-wrapper");
      return { diffs, scroll: wrap.scrollWidth, client: wrap.clientWidth };
    });
    const maxH = Math.max(...m.diffs.map((d) => d.h)).toFixed(1);
    const maxOver = Math.max(...m.diffs.map((d) => d.over)).toFixed(1);
    console.log(
      `[st-diff-1line ${width}px] 差の数=${m.diffs.length} 金=${m.diffs.filter((d) => d.best).length} 最大の高さ=${maxH}px 行の高さ=${m.diffs[0]?.line} セルからの最大のはみ出し=${maxOver}px wrapper=${m.scroll}/${m.client}`,
    );
    expect(m.diffs.length).toBeGreaterThan(0);
    for (const d of m.diffs) {
      expect(d.h, `${d.text} は1行`).toBeLessThanOrEqual(d.line + 1);
    }
    expect(m.scroll).toBeLessThanOrEqual(m.client + 1);
  });
}
