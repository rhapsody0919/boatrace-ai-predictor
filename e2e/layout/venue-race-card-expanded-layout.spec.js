// 会場のレースカードのミニ出走表で、開いた行の「今節前走」「部品交換」が折り返せず、6号艇の列が隠れないこと（G3 の点検 2026-11-26）。
// 本番 /venue/8（11/26）では、今節前走の3段（6着／6コース／11/25 11R）が .drt-nowrap の span で、部品交換が .drt-badge の札で
// 折れず、開いた後の表が枠より 72〜130px 広がった（375〜1920px の全幅）。venues-layout.spec.js の同じ趣旨の試験は値を
// textContent で平らに差し替えるので span が消え、この崩れを捕まえなかった。ここでは本番と同じ DOM の形を入れて測る
import { test, expect } from "../fixtures.js";

const PREV = [
  ["6着", "6コース", "11/25 9R"],
  ['<abbr title="妨（妨害失格）">妨</abbr>', "6コース", "11/25 5R"],
  ["1着", "1コース", "11/25 11R"],
  ["3着", "2コース", "11/25 11R"],
  ["3着", "4コース", "11/25 5R"],
  ["3着", "3コース", "11/25 9R"],
];
const PARTS = [
  "—",
  '<span class="drt-value drt-parts-changed"><span class="drt-badge"><span class="drt-part">リング</span><span class="drt-part">×１</span></span></span>',
  "—",
  "—",
  "—",
  "—",
];

async function expectSixthBoatInside(page) {
  await page.goto("/races/2026-09-24/1", { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").first();
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 30000 });
  await card.locator(".rcdt-expand-btn").click();
  await expect(
    card.locator("tbody tr", { hasText: "今節前走" }).first(),
  ).toBeVisible({ timeout: 30000 });

  const m = await card.evaluate(
    (el, { prev, parts }) => {
      for (const tr of el.querySelectorAll(".rcdt-collapsed-rows tr")) {
        const label = tr.children[0].textContent.trim();
        const cells = [...tr.children].slice(1);
        if (label === "今節前走")
          cells.forEach((td, i) => {
            const [finish, course, race] = prev[i];
            td.innerHTML = `<span class="drt-value">${finish}<span class="drt-sub drt-nowrap"> ${course}</span><span class="drt-sub drt-nowrap">${race}</span></span>`;
          });
        if (label === "部品交換")
          cells.forEach((td, i) => {
            td.innerHTML = parts[i];
          });
      }
      const wrap = el.querySelector(".rcdt-table-wrapper");
      const heads = [...el.querySelectorAll("thead tr:first-child th")];
      const overflow = wrap.scrollWidth - wrap.clientWidth;
      const label = getComputedStyle(el.querySelector("td.rcdt-label-cell"));
      const sticky = label.position === "sticky" && label.left === "0px";
      const overflowX = getComputedStyle(wrap).overflowX;
      const hint = Boolean(wrap.closest(".hscroll-hint"));
      // 1199px 以下は字を 11px 以上にするので、入らない表は横に送る（2026-12-17）。送りきった所で6号艇の列を測る
      wrap.scrollLeft = wrap.scrollWidth;
      return {
        overflow,
        overflowX,
        sticky,
        hint,
        lastBoatRight: heads[heads.length - 1].getBoundingClientRect().right,
        wrapRight: wrap.getBoundingClientRect().right,
      };
    },
    { prev: PREV, parts: PARTS },
  );

  if (page.viewportSize().width >= 1200) {
    expect(m.overflow, "開いた後の出走表の横スクロール").toBeLessThanOrEqual(1);
  } else if (m.overflow > 1) {
    // 1199px 以下で入らない表は、横に送れて、先頭の列が貼り付き、続きの手がかりの箱がある
    expect(m.overflowX, "横に送れる").toBe("auto");
    expect(m.sticky, "先頭の列が貼り付く").toBe(true);
    expect(m.hint, "続きの手がかり").toBe(true);
  }
  expect(m.lastBoatRight, "6号艇の列が枠の外").toBeLessThanOrEqual(
    m.wrapRight + 0.5,
  );
}

test("会場のレースカード: 開いた行の今節前走・部品交換が折れ、6号艇の列が枠の中にある", async ({
  page,
}) => {
  await expectSixthBoatInside(page);
});

// layout の幅（375・768・1024・1440・1920）の間の帯。412〜440px（カード 340〜390px）は「6コース」が 12px のまま
// 4〜32px、820px（iPad の縦、カード約342px）・960px（カード約257px）は部品交換の札などで 17〜26px はみ出した
// （PR #3525 ファン評価 1・2周目）。画面の幅でなくカードの幅で詰めるので、帯の代表で見る
for (const width of [412, 430, 820, 960]) {
  test(`会場のレースカード: ${width}px でも開いた行で6号艇の列が枠の中にある`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await expectSixthBoatInside(page);
  });
}
