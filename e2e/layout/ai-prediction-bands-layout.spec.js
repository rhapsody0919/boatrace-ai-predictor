// /ai-prediction の公開後の実績の「帯ごとの内訳（低・中・高）」を開いた状態で、375〜1920px のライト・ダークとも
// 横にはみ出さず、3列（帯の名前・線と点・件数）が重ならず、線と点が枠の中に収まり、点と枠の面の色が違うこと（オーナー承認のモック 2026-12-22、初めは開く）。
// 件数は alerts から数え、日ごとの boats の合計と合わせる（合わない日があると図は出ない）。時計は JST 12:00 に固定する
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const NOW = new Date("2026-12-21T03:00:00Z"); // JST 12:00
const rid = (date, no) => `${date}-02-${String(no).padStart(2, "0")}`;
// 1日分のアラート: 帯ごとに [3着以内, 圏外] を1件ずつ。最後の日は5号艇の低に外れを1件足す（0件・全外れの端を作る）
const alertsOf = (date, extraLoss) => {
  const out = [];
  let no = 1;
  for (const boat of [5, 6]) {
    for (const band of [0, 1, 2]) {
      out.push({ race_id: rid(date, no++), boat, band, pos: 2, excluded: false });
      out.push({ race_id: rid(date, no++), boat, band, pos: 5, excluded: false });
    }
  }
  if (extraLoss) out.push({ race_id: rid(date, no++), boat: 5, band: 0, pos: null, excluded: false });
  out.push({ race_id: rid(date, no++), boat: 6, band: 2, pos: 1, excluded: true }); // 返還など。数えない
  return out;
};
const boatsOf = (alerts) =>
  Object.fromEntries(
    [5, 6].map((boat) => {
      const mine = alerts.filter((a) => a.boat === boat && !a.excluded);
      return [boat, { all_n: 400, all_top3: 150, alert_n: mine.length, alert_top3: mine.filter((a) => a.pos !== null && a.pos <= 3).length }];
    }),
  );
const DAILY = Array.from({ length: 12 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 11, 20) - i * 86400000).toISOString().slice(0, 10);
  const alerts = alertsOf(date, i === 0);
  return { race_date: date, boats: boatsOf(alerts), alerts };
});

for (const theme of ["light", "dark"]) {
  test(`帯ごとの内訳は開いた${theme}で、横にはみ出さず、3列が重ならず、線と点が枠の中に収まる`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await page.clock.setFixedTime(NOW);
    await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
    await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
    await page.goto("/ai-prediction");
    const fig = page.getByTestId("ai-pred-bands");
    await expect(fig).toBeVisible({ timeout: 30000 });
    expect(await fig.evaluate((e) => e.open), "初めは開いている").toBe(true);
    // 開閉の印はページ下の節と同じ意味（閉じ ▼・開き ▲）
    const mark = () => fig.locator("summary").evaluate((el) => getComputedStyle(el, "::before").content);
    expect(await mark()).toBe('"▲"');
    await fig.locator("summary").click();
    expect(await mark()).toBe('"▼"');
    await fig.locator("summary").click();
    // 5号艇の低: 12日 × 2件 + 最後の日の外れ1件 = 25件中12件。除外の行は数えない
    await expect(page.getByTestId("ai-pred-band-5-0")).toContainText("25件中12件");
    await expect(page.getByTestId("ai-pred-band-6-2")).toContainText("24件中12件");

    await expect(page.getByTestId("ai-pred-bands-unsure")).toContainText("区分ごとの件数が少なく、区分の間の差は判断できません");
    await expect(fig).toContainText("見込みの区分ごとの内訳");
    await expect(fig).not.toContainText("帯");

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "横にはみ出さない").toBe(true);

    const rows = await page.locator("[data-testid^=ai-pred-band-][data-testid$='-0'],[data-testid^=ai-pred-band-][data-testid$='-1'],[data-testid^=ai-pred-band-][data-testid$='-2']").evaluateAll((els) =>
      els.map((row) => {
        const cells = [...row.children].map((c) => c.getBoundingClientRect());
        const track = row.children[1];
        const t = track.getBoundingClientRect();
        const dot = track.querySelector(".ai-pred__banddot")?.getBoundingClientRect();
        const whisk = track.querySelector(".ai-pred__bandwhisk")?.getBoundingClientRect();
        const bg = getComputedStyle(track).backgroundColor;
        const dotBg = track.querySelector(".ai-pred__banddot") ? getComputedStyle(track.querySelector(".ai-pred__banddot")).backgroundColor : null;
        return {
          id: row.dataset.testid,
          overlap: cells[0].right > cells[1].left + 0.5 || cells[1].right > cells[2].left + 0.5,
          cellOut: cells.some((c) => c.right > innerWidth + 0.5),
          trackW: t.width,
          dotIn: !dot || (dot.left >= t.left - 8 && dot.right <= t.right + 8),
          whiskIn: !whisk || (whisk.left >= t.left - 0.5 && whisk.right <= t.right + 0.5),
          dotDiffersFromTrack: dotBg !== null && dotBg !== bg,
        };
      }),
    );
    expect(rows.length).toBe(6);
    for (const r of rows) {
      expect(r.overlap, `${r.id}: 3列が重ならない`).toBe(false);
      expect(r.cellOut, `${r.id}: 画面の外へ出ない`).toBe(false);
      expect(r.trackW, `${r.id}: 線と点の枠が60px以上`).toBeGreaterThanOrEqual(60);
      expect(r.dotIn, `${r.id}: 点が枠の中`).toBe(true);
      expect(r.whiskIn, `${r.id}: 95%の線が枠の中`).toBe(true);
      expect(r.dotDiffersFromTrack, `${r.id}: 点と枠の面の色が違う（${theme}）`).toBe(true);
    }

    // 12px 未満の字が無い（図の中。共通の部品の「?」の丸・艇番の丸は、ここで大きさを決めないので除く）
    const small = await fig.evaluate((root) => {
      const out = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (el.closest(".term-hint__button, .rol-boat-badge")) continue;
        const px = parseFloat(getComputedStyle(el).fontSize);
        if (px < 12) out.push(`${el.className || el.tagName}: ${px}px`);
      }
      return [...new Set(out)];
    });
    expect(small, "12px 未満の字が無い").toEqual([]);
  });
}
