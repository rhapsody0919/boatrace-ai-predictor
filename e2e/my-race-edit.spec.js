// /my のレースのタブの足す・外す・並べ替え（race-board.md §5「今日のボードと同じ」）。足す板には中身のある部品だけを出し、
// 足した部品はレースボードの並び（boatai-user:layout:myRace）に残る。録画の日は 2026-12-05、時計 18:15 JST
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:myRace";
const RACE = "/my?race=2026-12-05-12-11";
// 既定の4つ（オーナー 2026-12-01、race-board.md §3）
const DEFAULT = ["展示", "期別の勝率（公式・算出期間）", "今節の得点率と準優の目安", "モーター2連率の推移（公式の累積）"];
const names = (page) => page.getByTestId("my-race-board").locator(".my-part__title h2").allTextContents();
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.items.map((it) => it.card), KEY);

async function open(page, saved = null) {
  await page.addInitScript(({ KEY, saved }) => {
    if (saved !== null) localStorage.setItem(KEY, saved);
    localStorage.setItem("boatai:cookie-consent", "rejected");
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  }, { KEY, saved });
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-board")).toBeVisible({ timeout: 20000 });
}

test("タブの行の＋ パネルで板を開き、中身のある部品だけから足すと末に入り保存に残る", async ({ page }) => {
  await open(page);
  expect(await names(page)).toEqual(DEFAULT);
  await page.getByRole("tablist").getByRole("button", { name: "＋ パネル" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "レースボードにパネルを足す（4 / 33）" })).toBeVisible();
  // まとまりは中身のある物だけ（期別の2連率・3連率・平均ST・モーター3連率は 2026-12-16 に中身が入った）
  // 分母は足せる部品の数（同じ部品は1つ）。並びがどのレースにも共通なことを板の頭で言う。買い目は最後のまとまり
  await expect(sheet.getByText("並びはどのレースにも共通")).toBeVisible();
  // AI予想の3部品を足した（2026-12-20、L4）。出走表は行を選ぶ板と一緒に足す板に出した（2026-12-19、取りまとめ）
  await expect(sheet.locator(".my-add-sheet__opt")).toHaveCount(33);
  for (const name of ["期別の2連率", "期別の3連率", "期別の平均 ST", "モーター3連率"]) await expect(sheet.getByText(name, { exact: false })).toHaveCount(1);
  await expect(sheet.locator(".my-add-sheet__group").last()).toHaveText("買い目");
  await expect(sheet.getByText("期別の2連率", { exact: false })).toHaveCount(1);
  // 想定コース（枠なり）のまとまりは中身が入った（2026-12-20、枠別・コース別の5部品）
  await expect(sheet.getByRole("heading", { name: "想定コース（枠なり）" })).toHaveCount(1);
  await expect(sheet.locator('[data-card^="myRace.course."]')).toHaveCount(5);
  await expect(sheet.locator('[data-card="myRace.before"]')).toBeDisabled();
  await sheet.locator('[data-card="myRace.recent10"]').click();
  await expect(page.getByRole("dialog")).toBeVisible(); // 選ぶだけでは足さない。帯の「決定」で足す（2026-12-22）
  await page.getByRole("dialog").getByRole("button", { name: "決定" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await names(page)).toEqual([...DEFAULT, "直近10走の着順"]);
  expect(await stored(page)).toEqual(["myRace.before", "myRace.period.winRate", "myRace.meet.score", "myRace.motor.top2Rate", "myRace.recent10"]);
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_part_add")))
    .toEqual([["event", "my_part_add", { part_type: "myRace.recent10", my_entry: "my_page" }]]);
  // 今日のボードの並びには入らない
  expect(await page.evaluate(() => localStorage.getItem("boatai-user:layout:my"))).toBeNull();
});

test("⋯の上へ・外す→元に戻す、⠿ のキーで動かし、再読みで残る", async ({ page }) => {
  await open(page);
  await part(page, DEFAULT[1]).getByRole("button", { name: `${DEFAULT[1]}のメニュー` }).click();
  await page.getByRole("menuitem", { name: "上へ" }).click();
  expect(await names(page)).toEqual([DEFAULT[1], DEFAULT[0], DEFAULT[2], DEFAULT[3]]);
  await part(page, DEFAULT[2]).getByRole("button", { name: `${DEFAULT[2]}のメニュー` }).click();
  await page.getByRole("menuitem", { name: "レースボードから外す" }).click();
  expect(await names(page)).toEqual([DEFAULT[1], DEFAULT[0], DEFAULT[3]]);
  await expect(page.getByText(`${DEFAULT[2]}をレースボードから外した`)).toBeVisible();
  await page.getByRole("button", { name: "元に戻す" }).click();
  expect(await names(page)).toEqual([DEFAULT[1], DEFAULT[0], DEFAULT[2], DEFAULT[3]]);
  const grip = page.getByRole("button", { name: `${DEFAULT[3]}を動かす` });
  await grip.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  expect(await names(page)).toEqual([DEFAULT[1], DEFAULT[0], DEFAULT[3], DEFAULT[2]]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-board")).toBeVisible({ timeout: 20000 });
  expect(await names(page)).toEqual([DEFAULT[1], DEFAULT[0], DEFAULT[3], DEFAULT[2]]);
});

test("全部外すと空の状態になり、最初の並びに戻せる", async ({ page }) => {
  await open(page);
  for (const name of DEFAULT) {
    await part(page, name).getByRole("button", { name: `${name}のメニュー` }).click();
    await page.getByRole("menuitem", { name: "レースボードから外す" }).click();
  }
  await expect(page.getByText("レースボードは空。並びはどのレースにも共通。最初の並びに戻せる。")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "最初の並びに戻す" }).click();
  expect(await names(page)).toEqual(DEFAULT);
});

test("新しい版で保存した並びは編集させず、上の＋ パネル・⋯・⠿ を出さない", async ({ page }) => {
  await open(page, JSON.stringify({ version: 2, scene: "myRace", items: [] }));
  expect(await names(page)).toEqual(DEFAULT);
  await expect(page.getByRole("tablist").getByRole("button", { name: "＋ パネル" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `${DEFAULT[0]}のメニュー` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /パネルを足す/ })).toHaveCount(0);
});

test("足せる部品を全部入れると末のボタンは押せず「全部入っている」", async ({ page }) => {
  await open(page);
  const plus = page.getByRole("tablist").getByRole("button", { name: "＋ パネル" });
  // 1つずつ開いて決定すると29回の往復で 56〜60 秒かかり、上限の 60 秒を超えて nightly が赤になった。
  // 板は複数を選んで1回の「決定」で足せるので、全部を板で選んでから足す（1つずつ足す形は最初の試験が見る）
  await plus.click();
  const sheet = page.getByRole("dialog");
  for (const card of ["myRace.entryTable", "myRace.recent10", "myRace.period.top2Rate", "myRace.period.top3Rate", "myRace.period.avgSt", "myRace.motor.top3Rate", "myRace.meet.st", "myRace.bet.similarTop", "myRace.bet.manshu", "myRace.bet.ticket",
    "myRace.course.stats", "myRace.period.trend", "myRace.motor.trend", "myRace.course.firstRate", "myRace.course.top2Rate", "myRace.course.top3Rate", "myRace.course.avgSt", "myRace.odds",
    "myRace.ai.finish", "myRace.ai.firstSecond", "myRace.ai.alert", "myRace.before.start", "myRace.before.water",
    "myRace.nige.loss", "myRace.nige.sim", "myRace.entry.course", "myRace.venue.tendency", "myRace.pit.report", "myRace.meet.rank"]) {
    await sheet.locator(`[data-card="${card}"]`).click();
  }
  await sheet.getByRole("button", { name: "決定" }).click();
  await expect(sheet).toHaveCount(0);
  expect(await stored(page)).toHaveLength(33);
  await expect(page.getByRole("button", { name: "足せるパネルは全部入っている" })).toBeDisabled();
});
