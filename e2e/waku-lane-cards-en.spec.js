// 日本語以外の枠別情報タブは、コース別の決まり手の表（ja だけ）が無いので、まくられ・差されと逃がし率の2枚を残す
// （日本語の画面からだけ外した、オーナー 2026-12-26。元の race-detail-nigashi*.spec.js の確かめを /en で引き継ぐ）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/en/race/2026-09-27-02-11";
const LATER = "(the nationwide figure is the latest tally and includes runs after this race)";

function runsOf(kinds) {
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}
// 進入2コースで走った走（逃げられた・逃げられていない）と、ほかのコースの走（数えない）
const course2 = ({ nigashi = 0, other = 0, otherCourse = 0 }) =>
  runsOf([
    ...Array(nigashi).fill({ course: 2, rank1: 2, technique: "逃げ" }),
    ...Array(other).fill({ course: 2, rank1: 1, technique: "差し" }),
    ...Array(otherCourse).fill({ course: 3, rank1: 2, technique: "逃げ" }),
  ]);

const baselineRows = (to) =>
  [50.0, 54.0].map((rate, i) => ({
    venue_code: i + 1, runs: 1000, nigashi_rate: rate,
    window_start: i === 0 ? "2025-12-03" : "2025-12-02", window_end: to,
  }));

async function open(page, runs, { to = "2026-09-26", baselineFails = false } = {}) {
  await stubRacerScopedRuns(page, runs);
  await page.route("**/rest/v1/venue_course_technique_baseline?*", (route) =>
    baselineFails
      ? route.fulfill({ status: 500, json: { message: "boom" } })
      : route.fulfill({ json: baselineRows(to) }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^Lane Stats$/ }).click();
  return page.getByTestId("nigashi-card");
}

async function openHint(page, card) {
  await card.locator("h3 .term-hint__button").click();
  return page.getByRole("note");
}

test("2枚が残り、逃がし率は k/n と率に全国の1行を添える 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const card = await open(page, course2({ nigashi: 9, other: 8, otherCourse: 5 }));
  await expect(card.getByTestId("nigashi-value")).toHaveText("9 of 17 runs53%");
  await expect(card.getByTestId("nigashi-national")).toHaveText("2,000 runs52%");
  await expect(card.locator(".course1-loss-row dt").last()).toHaveText("Nationwide Course 2 rate");
  await expect(card.getByTestId("nigashi-value").locator("xpath=..")).toHaveClass(/is-muted/);
  await expect(page.getByTestId("course1-loss")).toBeVisible();
  await expect(page.getByTestId("course-kimarite")).toHaveCount(0);
  const note = await openHint(page, card);
  await expect(note.locator(".term-hint__period")).toContainText("Nationwide: 2025/12/02–2026/09/26");
  await expect(note).not.toContainText(LATER);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("30走以上は薄くしない。基準の終わりがレースの日以後なら後の走の断りを出す", async ({ page }) => {
  const card = await open(page, course2({ nigashi: 17, other: 17 }), { to: "2026-09-27" });
  await expect(card.getByTestId("nigashi-value")).toHaveText("17 of 34 runs50%");
  await expect(card.getByTestId("nigashi-value").locator("xpath=..")).not.toHaveClass(/is-muted/);
  const note = await openHint(page, card);
  await expect(note.locator(".term-hint__period")).toContainText(LATER);
});

test("全国の取得に失敗しても選手の値は出し、失敗を1行で出す", async ({ page }) => {
  const card = await open(page, course2({ nigashi: 3, other: 2 }), { baselineFails: true });
  await expect(card.getByTestId("nigashi-value")).toHaveText("3 of 5 runs60%");
  await expect(card).toContainText("Could not load the nationwide figure.");
  await expect(card.getByTestId("nigashi-national")).toHaveCount(0);
});

test("進入2コースの走が無いときは、値を出さず走が無いと出す", async ({ page }) => {
  const card = await open(page, course2({ otherCourse: 4 }));
  await expect(card).toContainText("has no runs from starting course 2");
  await expect(card.getByTestId("nigashi-value")).toHaveCount(0);
});

test("/en/ のまくられ・差されは、選手名のほかに日本語が混ざらない", async ({ page }) => {
  await open(page, runsOf([
    ...Array(25).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(5).fill({ course: 1, rank1: 3, technique: "まくり" }),
    ...Array(4).fill({ course: 1, rank1: 2, technique: "差し" }),
  ]));
  const card = page.getByTestId("course1-loss");
  await expect(card).toContainText("15%");
  await expect(card.locator(".course1-loss-period")).toBeVisible();
  const text = await card.evaluate((el) => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll("[translate=no]").forEach((n) => n.remove());
    return clone.textContent;
  });
  expect(text).not.toMatch(/[぀-ヿ一-龯]/);
});

// カード自身の取得失敗（records===null）の分岐。/my の失敗の試験は、カードを出す前の部品の失敗（InlineFetchError）を見る
test("走の取得に失敗したら2枚とも alert を出し、0走の文に倒さない", async ({ page }) => {
  await stubRacerScopedRuns(page, [], { fail: true });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^Lane Stats$/ }).click();
  const loss = page.getByTestId("course1-loss");
  await expect(loss.getByRole("alert")).toHaveText("Could not load Makuri (taken) / Sashi (taken) in starting course 1.", { timeout: 40000 });
  const nigashi = page.getByTestId("nigashi-card");
  await expect(nigashi.getByRole("alert").first()).toHaveText("Could not load the runs lost to a nige from course 2.");
  for (const card of [loss, nigashi]) {
    await expect(card).not.toContainText("has no runs");
    await expect(card.locator(".course1-loss-row")).toHaveCount(0);
  }
});

test("6艇の表を当地に替えても、まくられ・差されの値は変わらず、期間の違いの断りが当地の文に替わる", async ({ page }) => {
  await open(page, runsOf([
    ...Array(25).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(5).fill({ course: 1, rank1: 3, technique: "まくり" }),
    ...Array(4).fill({ course: 1, rank1: 2, technique: "差し" }),
  ]));
  const card = page.getByTestId("course1-loss");
  const values = card.locator(".course1-loss-row dd");
  await expect(values.first()).toContainText("5 of 34 races");
  const before = await values.allTextContents();
  const note = card.locator(".course1-loss-period");
  await expect(note).toContainText("(last 3 terms, official) cover a different period");
  await page.locator(".six-boat-course button", { hasText: /^This venue$/ }).click();
  await expect(note).toContainText("covers only this venue, while this card covers all venues");
  await expect(note).not.toContainText("last 3 terms, official");
  expect(await values.allTextContents()).toEqual(before);
});

test("1440px: 下の3枚は同じ行に並ぶ", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const card = await open(page, course2({ nigashi: 3, other: 2 }));
  await expect(card).toBeVisible();
  await expect(page.locator(".rwit-lower .nsc-card")).toBeVisible({ timeout: 30000 });
  const tops = await page
    .locator("[data-testid=course1-loss], .rwit-lower .nsc-card, .rwit-lower .race-split__side")
    .evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops).toHaveLength(3);
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
});
