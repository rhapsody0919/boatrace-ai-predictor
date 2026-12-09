// 「?」の吹き出しは、中身が開いた側に入らなければ反対の側へ、どちらにも入らなければ画面の中へずらし、
// 画面に入る長さの説明を最後の段まで切らずに出すことを守る（375px で見出しの「?」が上に開き、末尾が切れた。
// オーナー 2026-12-09「別の PR で直す」、visual-designer の案 D）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";

function runs() {
  const kinds = [
    ...Array(25).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(5).fill({ course: 1, rank1: 3, technique: "まくり" }),
    ...Array(4).fill({ course: 1, rank1: 2, technique: "差し" }),
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

// 6艇の表の見出しの「?」（中身 約215px）を、上にも下にも入らない低い画面（375×420、下のナビ 100px）の中ほどで開く。
// 直す前は上の余白（約190px）に押し込めて末尾が切れた。長い説明（逃がし率の4段 約430px）の 375×812 と同じ形
test("375px の低い画面: 見出しの「?」の説明を切らずに画面の中に出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 420 });
  await stubRacerScopedRuns(page, runs());
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const button = page.locator(".six-boat-course .term-hint__button").first();
  await button.evaluate((n) => n.scrollIntoView({ block: "center" }));
  await button.click();
  const note = page.getByRole("note");
  await expect(note).toBeVisible();
  const m = await note.evaluate((n) => {
    const r = n.getBoundingClientRect();
    const nav = document.querySelector(".race-bottom-nav")?.getBoundingClientRect().top ?? window.innerHeight;
    return { scroll: n.scrollHeight, client: n.clientHeight, top: r.top, bottom: r.bottom, nav };
  });
  // 中身は画面より短いので、スクロールせずに全部見え、続きの印（下端のぼかし）も出さない
  await expect(note).not.toHaveClass(/term-hint__popover--scrolls/);
  expect(m.scroll).toBeLessThanOrEqual(m.client + 1);
  expect(m.top).toBeGreaterThanOrEqual(0);
  expect(m.bottom).toBeLessThanOrEqual(m.nav + 1);
});

// 見出しの「?」は上へ開くのが決まりだが、上の余白（160px 以上）に中身（約215px）が入らず下に入るときは、下へ開いて全部出す
test("375px: 上に入らない見出しの「?」は、入る下の側へ開く", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await stubRacerScopedRuns(page, runs());
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const button = page.locator(".six-boat-course .term-hint__button").first();
  await button.evaluate((n) => n.scrollIntoView({ block: "start" }));
  await button.evaluate((n) => window.scrollBy(0, n.getBoundingClientRect().top - 190));
  const box = await button.boundingBox();
  await button.click();
  const note = page.getByRole("note");
  await expect(note).toBeVisible();
  const m = await note.evaluate((n) => ({ scroll: n.scrollHeight, client: n.clientHeight, top: n.getBoundingClientRect().top }));
  expect(m.top).toBeGreaterThan(box.y + box.height);
  expect(m.scroll).toBeLessThanOrEqual(m.client + 1);
});

// 片側に十分な余白（320px 以上）があれば、入りきらなくても「?」を覆わずその側に開き、下端をぼかして続きを示す
// （ST考察の説明 約450px を 375×812 の中ほどで開くと、画面の中へずらす形では「?」と見出しを 40px 覆った。ファン評価 2026-12-09）
test("375×812: 入りきらない説明でも、片側に余白があれば「?」を覆わず下端をぼかす", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await stubRacerScopedRuns(page, runs());
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const button = page.locator(".rsc-title .term-hint__button");
  await button.evaluate((n) => n.scrollIntoView({ block: "center" }));
  const box = await button.boundingBox();
  await button.click();
  const note = page.getByRole("note");
  await expect(note).toBeVisible();
  const r = await note.evaluate((n) => n.getBoundingClientRect().toJSON());
  const covers = r.top < box.y + box.height && r.bottom > box.y;
  expect(covers).toBe(false);
  await expect(note).toHaveClass(/term-hint__popover--scrolls/);
});
