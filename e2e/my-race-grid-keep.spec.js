// /my のレースボードで置き場（item の pc、ADR-0108 の追記 2026-12-17）を動かした後に、ほかの操作で置き場が消えない・動かないこと（P1、取りまとめ 2026-12-17）。
// 足す・外す→元に戻す・「＋気になる」の後も、動かした部品の pc はそのまま。格子の ⋯ の幅±・高さ± はキーボードで大きさを変える手段（#5249 の P2）。
// 録画の日は 2026-12-05、時計 18:15 JST（住之江 11R は今日のレースなので「＋気になる」が出る）
import { test, expect } from "./fixtures.js";
import { settled } from "./settled.js";

const KEY = "boatai-user:layout:myRace";
const RACE = "/my?race=2026-12-05-12-11";
const DEFAULT = ["展示", "期別の勝率（公式・算出期間）", "今節の得点率と準優の目安", "モーター2連率の推移（公式の累積）"];
const CARDS = ["myRace.before", "myRace.period.winRate", "myRace.meet.score", "myRace.motor.top2Rate"];
const board = (page) => page.getByTestId("my-race-board");
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const pcs = async (page) => Object.fromEntries((await stored(page)).items.filter((it) => CARDS.includes(it.card)).map((it) => [it.card, it.pc]));
const menu = (page, name) => part(page, name).getByRole("button", { name: `${name}のメニュー` });

/** 1440px で開き、モーターを左上へ動かして格子に入れる。動かした後の置き場を返す */
async function openPlaced(page) {
  // 高さ 1000px だと4つ目の部品の取っ手が画面の外に出ることがあり（字の高さで前後する）、押しても何にも当たらない
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.addInitScript(() => { localStorage.setItem("boatai:cookie-consent", "rejected"); localStorage.setItem("boatai-user:my-save-notice-dismissed", "1"); }); // 初回の保存の案内は閉じた状態から始める（案内が板を押し下げると、取っ手の座標がずれる）
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(board(page)).toBeVisible({ timeout: 20000 });
  // 展示の部品は読み込み中の高さ（240px）から表に替わって高さが変わる。取っ手の位置を測る前に表を待つ（ずれると掴み損ねる）
  await expect(part(page, DEFAULT[0]).locator(".drt-table")).toBeVisible({ timeout: 30000 });
  // 期別・今節・モーターの部品も読み込みが終わるまで待つ。押している間に部品が伸びると取っ手の座標がずれる（#5337・#5339 の 8/8）
  await expect(board(page).locator("[aria-busy='true']")).toHaveCount(0, { timeout: 30000 });
  // 期別とモーターの読み込み中の字・板の上の札は aria-busy を持たず、上の待ちを通り抜ける。この spec の1レース分の
  // 取得は録画に無く CI では素通しになり、届く時刻が実行ごとに変わる。取得が止み、部品の位置と大きさが動かなくなってから測る
  await page.waitForLoadState("networkidle");
  await settled(() => page.locator(".my-part").evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map(Math.round);
  })));
  const grip = page.getByRole("button", { name: `${DEFAULT[3]}を動かす` });
  const g = await grip.boundingBox();
  const top = (await part(page, DEFAULT[0]).boundingBox()).y;
  const half = (await board(page).boundingBox()).width / 2;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x - half / 2, (g.y + top) / 2, { steps: 4 });
  await page.mouse.move(g.x + g.width / 2 - half, top + 4, { steps: 4 });
  await page.mouse.up();
  await expect(board(page)).toHaveClass(/my-dashboard__parts--grid/);
  const before = await pcs(page);
  expect(before["myRace.motor.top2Rate"]).toMatchObject({ x: 0, y: 0 });
  return before;
}

test("置き場を動かした後に部品を足しても、前からの部品の置き場は変わらない", async ({ page }) => {
  const before = await openPlaced(page);
  await page.getByRole("tablist").getByRole("button", { name: "＋ パネル" }).click();
  await page.getByRole("dialog").locator('[data-card="myRace.recent10"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "決定" }).click();
  await expect(part(page, "直近10走の着順")).toBeVisible();
  expect(await pcs(page)).toEqual(before);
});

test("置き場を動かした後に外して「元に戻す」と、外した部品は元の置き場に戻り、ほかの部品も動かない", async ({ page }) => {
  const before = await openPlaced(page);
  await menu(page, DEFAULT[1]).click();
  await page.getByRole("menuitem", { name: "レースボードから外す" }).click();
  await expect(part(page, DEFAULT[1])).toHaveCount(0);
  const { "myRace.period.winRate": removed, ...rest } = before;
  expect(await pcs(page)).toEqual(rest); // 外した間も、残りの部品の置き場は保存のまま
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(part(page, DEFAULT[1])).toBeVisible();
  expect(await pcs(page)).toEqual({ ...rest, "myRace.period.winRate": removed });
});

test("置き場を動かした後に「＋気になる」を押しても、レースボードの置き場は変わらない", async ({ page }) => {
  const before = await openPlaced(page);
  await page.getByRole("button", { name: /＋気になる/ }).first().click();
  await expect(page.getByRole("button", { name: /＋気になる/ })).toHaveCount(0);
  expect(await pcs(page)).toEqual(before);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(board(page)).toHaveClass(/my-dashboard__parts--grid/);
  expect(await pcs(page)).toEqual(before);
});

test("格子の ⋯ の幅±・高さ± をキーボードで押すと1列・1段ずつ変わり、部品の最大で止まる", async ({ page }) => {
  const before = await openPlaced(page);
  await menu(page, DEFAULT[1]).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "高さ ＋" }).focus();
  await page.keyboard.press("Enter");
  const p0 = before["myRace.period.winRate"];
  expect((await pcs(page))["myRace.period.winRate"]).toMatchObject({ w: p0.w, h: p0.h + 1 });
  await page.getByRole("menuitem", { name: "幅 －" }).click(); // メニューは閉じず、続けて押せる
  expect((await pcs(page))["myRace.period.winRate"]).toMatchObject({ w: p0.w - 1 });
  const grow = page.getByRole("menuitem", { name: "幅 ＋" });
  for (let i = 0; i < 10 && (await grow.isEnabled()); i += 1) await grow.click();
  const p1 = (await pcs(page))["myRace.period.winRate"];
  expect(p1.w).toBe(Math.min(8, 12 - p1.x)); // 期別は 8列まで。端では押せない
  await expect(grow).toBeDisabled();
  // 「幅 －｜幅 ＋」「高さ －｜高さ ＋」が同じ行に並ぶ（今の大きさの行は2列をまたぐ）
  const top = async (name) => (await page.getByRole("menuitem", { name }).boundingBox()).y;
  expect(await top("幅 －")).toBe(await top("幅 ＋"));
  expect(await top("高さ －")).toBe(await top("高さ ＋"));
  await expect(page.locator(".my-part__grid-size .my-part__size-label")).toHaveText(`幅 ${p1.w} / 12・高さ ${p1.h}段`);
  // 置き場の無い板では、⋯ は今までの「大きさ ▾」のまま（幅±・高さ± は出さない）
  await page.evaluate((k) => localStorage.removeItem(k), KEY);
  await page.reload({ waitUntil: "domcontentloaded" });
  await menu(page, DEFAULT[0]).click();
  await expect(page.getByRole("menuitem", { name: "大きさ" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "幅 ＋" })).toHaveCount(0);
});
