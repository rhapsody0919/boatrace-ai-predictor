// 毎朝の X 投稿の画像（型3 今日走る新人・型4 優勝戦）の HTML に要の値・応援・断りが入り、禁止語が無く、値がエスケープされ、
// screenshotHtml が setContent で撮って回数の上限で止まりブラウザを閉じること（設計 #5320）。Linux では本物の Chromium で撮り、幅 1080・題が上の 1350px に入るかを見る
import { test } from "node:test";
import assert from "node:assert/strict";
import { createChromiumHeadless } from "../../api/_lib/snsHeadless.js";
import { launchChromium } from "../lib/launchChromium.js";
import {
  clipTitle,
  finalHtml,
  rookiesHtml,
} from "../lib/pure/morningImageB.js";
import { withRealChromiumLock } from "./realChromiumTestLock.js";

// 値は 2026-12-21 の見本（tmp-mock/morning-post/data）の一部
const rookiesView = {
  dateLabel: "12/21（月）",
  today: "2026-12-21",
  cheer:
    "龍神レーダーは、ボートレース界の期待の新星を応援しております。今日も無事故で。",
  rookies: [
    {
      name: "青島 凜汰郎",
      grade: "B2",
      firstRunDate: "2026-11-13",
      races: [
        { boat: 6, venue: "びわこ", raceNo: 5, closeAt: "12:17" },
        { boat: 6, venue: "びわこ", raceNo: 10, closeAt: "14:40" },
      ],
    },
    {
      name: "倉持 幸太郎",
      grade: "B2",
      firstRunDate: "2026-11-12",
      races: [{ boat: 6, venue: "蒲郡", raceNo: 1, closeAt: "15:17" }],
    },
    {
      name: "中村 勘一",
      grade: "B2",
      firstRunDate: "2026-11-08",
      races: [{ boat: 5, venue: "下関", raceNo: 2, closeAt: "15:53" }],
    },
  ],
};
const finalView = {
  venue: "尼崎",
  raceNo: 12,
  closeAt: "16:03",
  dateLabel: "12/21（月）",
  title: "ニッカングローリー賞競走ニッカンコム杯〜まくって〜",
  entries: [
    { boat: 1, name: "山下 大輝", grade: "A1", p: 0.798539, meet: [] },
    { boat: 2, name: "土屋 南", grade: "A2", p: 0.0630544, meet: [3, 2] },
    { boat: 3, name: "塩田 北斗", grade: "A1", p: 0.052558, meet: [1, 5] },
    { boat: 4, name: "白神 優", grade: "A1", p: 0.0393778, meet: [2] },
    { boat: 5, name: "栗城 匠", grade: "A1", p: 0.0390477, meet: [4] },
    { boat: 6, name: "柳沢 一", grade: "A1", p: 0.00742353, meet: [3, 2, 1, 2] },
  ],
  caution: { pct: 27, label: "堅め" },
};
const BANNED = /数え|似た|ふつう|いつも/;
const includesAll = (html, words) =>
  words.forEach((w) => assert.ok(html.includes(w), `HTML に「${w}」が無い`));

test("型3: 名前・級・期間・艇番・会場R・締切・応援の一言が入る", () => {
  const html = rookiesHtml(rookiesView);
  includesAll(html, [
    "青島 凜汰郎",
    "B2",
    "1か月",
    "びわこ5R",
    "12:17",
    "bt6",
    "今日走る新人 3人",
    rookiesView.cheer,
  ]);
  assert.ok(!BANNED.test(html));
  assert.ok(
    !/https?:|@import|<link|<img|src=/.test(html),
    "外部の読み込みを入れない",
  );
});

test("型4: 要の値が入り、20歳以上の文は無く、結果の保証でない断りは残る", () => {
  const html = finalHtml(finalView);
  includesAll(html, [
    "尼崎 優勝戦 12R",
    "16:03締切",
    "ニッカングローリー賞競走",
    "12/21（月）最終日",
    "山下 大輝",
    "A1",
    "80<small>%",
    "27%",
    "堅め",
    "AI予想は結果を保証するものではありません",
  ]);
  assert.ok(!html.includes("20歳"));
  assert.ok(!BANNED.test(html));
  assert.equal(
    (html.match(/class="rw fv"/g) ?? []).length,
    1,
    "1着の見込みがいちばん高い艇だけ枠で囲む",
  );
});

test("節の名が40字を超えると省略の印で収まり、40字以内はそのまま", () => {
  const long = "あ".repeat(60);
  assert.equal([...clipTitle(long)].length, 40);
  assert.ok(clipTitle(long).endsWith("…"));
  assert.equal(clipTitle("あ".repeat(40)), "あ".repeat(40));
});

test("値は HTML エスケープされる", () => {
  const evil = '<script>alert(1)</script>&"';
  const a = rookiesHtml({
    ...rookiesView,
    cheer: evil,
    rookies: [{ ...rookiesView.rookies[0], name: evil }],
  });
  const b = finalHtml({ ...finalView, title: evil, venue: evil });
  for (const html of [a, b]) {
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;script&gt;"));
  }
});

test("screenshotHtml: setContent に html を渡し、回数の上限で止まり、ブラウザを閉じる", async () => {
  const log = { html: [], closed: 0, widths: [] };
  const launch = async () => ({
    newContext: async ({ viewport }) => {
      log.widths.push(viewport.width);
      return {
        newPage: async () => ({
          setContent: async (h) => log.html.push(h),
          evaluate: async () => {},
          locator: (sel) => ({
            first: () => ({
              screenshot: async () => Buffer.from(`png:${sel}`),
            }),
          }),
        }),
      };
    },
    close: async () => {
      log.closed += 1;
    },
  });
  const headless = createChromiumHeadless({ launch, maxInspections: 2 });
  const r = await headless.screenshotHtml({ html: "<p>a</p>" });
  assert.equal(String(r.png), "png:body");
  await headless.screenshotHtml({
    html: "<p>b</p>",
    width: 600,
    element: ".x",
  });
  assert.deepEqual(log.html, ["<p>a</p>", "<p>b</p>"]);
  assert.deepEqual(log.widths, [1080, 600]);
  await assert.rejects(
    headless.screenshotHtml({ html: "c" }),
    /public_check_budget/,
  );
  assert.equal(log.closed, 2);
  assert.equal(log.html.length, 2);
});

test(
  "本物の Chromium で型3を撮る: 幅 1080、題の下端が 1350px より上",
  { skip: process.platform !== "linux" && "Linux 専用（CI で実行）" },
  // 本物の Chromium を起こす試験どうしが並ぶと互いのブラウザを止めるので、1つずつ回す（realChromiumTestLock.js）
  () => withRealChromiumLock(async () => {
    const previous = process.env.VERCEL;
    process.env.VERCEL = "1";
    try {
      const many = {
        ...rookiesView,
        rookies: Array.from({ length: 29 }, (_, i) => ({
          ...rookiesView.rookies[i % 3],
          name: `新人 ${i}`,
        })),
      };
      const html = rookiesHtml(many);
      const { png } = await createChromiumHeadless({
        maxInspections: 1,
      }).screenshotHtml({ html });
      assert.equal(png.readUInt32BE(16), 1080, "PNG の幅");
      const browser = await launchChromium();
      try {
        const page = await browser.newPage({
          viewport: { width: 1080, height: 800 },
        });
        await page.setContent(html);
        await page.evaluate(() => document.fonts.ready);
        const bottom = await page.evaluate(
          () => document.querySelector(".sub").getBoundingClientRect().bottom,
        );
        assert.ok(bottom < 1350, `題の下端 ${bottom}`);
      } finally {
        await browser.close();
      }
    } finally {
      if (previous === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previous;
    }
  }),
);
