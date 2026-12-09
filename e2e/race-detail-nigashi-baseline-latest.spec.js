// 逃がし率のカードが、本文に値・母数と全国の数字だけを出し、30走未満を薄い色にし、期間と注を見出しの「?」に入れることを守る。
// 全国の基準（venue_course_technique_baseline）は毎朝、今日から見た期間で作り直すので、過去のレースでは後の走が混ざる。
// そのときだけ「?」の集計期間の段に断りを足す（E-23、db-draft §2、オーナー 2026-12-09「3件とも推奨どおり」「作り直す」）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";
const LATER = "（全国は最新の集計で、このレースより後の走も入っています）";

function runs(n) {
  const kinds = Array.from({ length: n }, (_, i) =>
    i % 2 === 0
      ? { course: 2, rank1: 2, technique: "逃げ" }
      : { course: 2, rank1: 1, technique: "差し" },
  );
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

async function open(page, windowEnd, n = 8) {
  await stubRacerScopedRuns(page, runs(n));
  await page.route("**/rest/v1/venue_course_technique_baseline?*", (route) =>
    route.fulfill({
      json: [
        {
          venue_code: 1,
          runs: 1000,
          nigashi_rate: 50.0,
          window_start: "2025-12-03",
          window_end: windowEnd,
        },
        {
          venue_code: 2,
          runs: 1000,
          nigashi_rate: 54.0,
          window_start: "2025-12-02",
          window_end: windowEnd,
        },
      ],
    }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const card = page.getByTestId("nigashi-card");
  await expect(card.getByTestId("nigashi-national")).toHaveText("2,000走52%");
  return card;
}

async function openHint(page, card) {
  await card.getByRole("button", { name: "用語の説明" }).click();
  const note = page.getByRole("note");
  await expect(note).toContainText("逃がし率とは");
  return note;
}

test("30走未満は値の行を薄い色にし、過去のレースでは「?」の集計期間に2つの期間と後の走の断りを出す", async ({
  page,
}) => {
  const card = await open(page, "2026-12-08");
  const row = card.getByTestId("nigashi-value").locator("xpath=..");
  await expect(row).toHaveClass(/is-muted/);
  await expect(card).not.toContainText(LATER);
  const note = await openHint(page, card);
  const period = note.locator(".term-hint__period");
  await expect(period).toContainText("選手 当社データ ");
  await expect(period).toContainText(`全国 2025/12/02〜2026/12/08${LATER}`);
  // 「?」は §14 の段の順（意味 → 集計期間 → 読み方 → 確かめた事）
  await expect(note).toContainText(
    "読み方30走未満は数字を薄い色にしています。今日の2号艇が2コースに入るのは艇番どおりに入る想定で、",
  );
  await expect(note).toContainText(
    "確かめた事この走数では、選手どうしの値の差の大半は偶然のぶれです。",
  );
});

test("30走以上は値の行を薄くしない", async ({ page }) => {
  const card = await open(page, "2026-09-26", 34);
  await expect(card.getByTestId("nigashi-value")).toHaveText("34走中17走50%");
  const row = card.getByTestId("nigashi-value").locator("xpath=..");
  await expect(row).not.toHaveClass(/is-muted/);
  // 名前の段の下に数字の段（2行とも）。% の右端は本人と全国でそろう（取りまとめ 12/9）
  const boxes = await card.locator(".course1-loss-row").evaluateAll((rows) =>
    rows.map((r) => {
      const dt = r.querySelector("dt").getBoundingClientRect();
      const dd = r.querySelector("dd").getBoundingClientRect();
      return { below: dd.top >= dt.bottom - 1, right: Math.round(dd.right) };
    }),
  );
  expect(boxes.map((b) => b.below)).toEqual([true, true]);
  expect(boxes[0].right).toBe(boxes[1].right);
  // 目立つ順は % ＞ 名前（オーナー 12/9）。% の字は名前の字より大きく太い
  const [nameSize, pctSize, pctWeight] = await card
    .getByTestId("nigashi-value")
    .evaluate((dd) => {
      const dt = dd.parentElement.querySelector("dt");
      const pct = dd.querySelector("span");
      return [
        parseFloat(getComputedStyle(dt).fontSize),
        parseFloat(getComputedStyle(pct).fontSize),
        Number(getComputedStyle(pct).fontWeight),
      ];
    });
  expect(pctSize).toBeGreaterThan(nameSize);
  expect(pctWeight).toBeGreaterThanOrEqual(600);
});

test("基準の期間の終わりがレースの日と同じでも、同じ日の後のレースが入るので断る", async ({
  page,
}) => {
  const card = await open(page, "2026-09-27");
  const note = await openHint(page, card);
  await expect(note.locator(".term-hint__period")).toContainText(LATER);
});

test("基準の期間がレースの前日まで（今日のレースと同じ）なら断らない", async ({
  page,
}) => {
  const card = await open(page, "2026-09-26");
  const note = await openHint(page, card);
  await expect(note.locator(".term-hint__period")).toContainText(
    "全国 2025/12/02〜2026/09/26",
  );
  await expect(note).not.toContainText("このレースより後の走");
});
