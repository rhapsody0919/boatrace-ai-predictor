// 毎朝の X 投稿の画像（型1 早見表・型2 昨日の答え合わせ）の HTML が、要の値・断りを持ち、禁止語と20歳の文言を含まず、文字をエスケープし、1080px 幅で要の数字が上の 1350px に入ることを守る。
// 値は 2026-12-20/21 の見本の一部。外部接続なし。撮る部分は @sparticuz/chromium が Linux 専用なので Linux（CI）でだけ回す（macOS では飛ばす）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerHtml, sheetHtml } from "../lib/pure/morningImageA.js";
import { launchChromium } from "../lib/launchChromium.js";
import { createChromiumHeadless } from "../../api/_lib/snsHeadless.js";
import { withRealChromiumLock } from "./realChromiumTestLock.js";

const cell = (rno, start, pct, level, alertBoat = null) => ({ rno, start, pct, level, alertBoat });
const sheetView = {
  date: "12/21",
  weekday: "月",
  racesTotal: 144,
  highCount: 47,
  venues: [
    { name: "桐生", cells: [cell(1, "15:20", 51, "mid"), cell(2, "15:45", 58, "high", 5), cell(3, "16:14", 71, "high", 6)] },
    { name: "津<script>&", cells: [cell(1, "11:12", 43, "low")] },
  ],
};

const c = (rno, pct, place, extra = {}) => ({ rno, pct, place, ...extra });
const answerView = {
  date: "12/20",
  weekday: "日",
  alerts: [
    { name: "戸田", rno: 4, boat: 6, player: "井口 佳典", grade: "A1", place: 2 },
    { name: "蒲郡", rno: 4, boat: 5, player: "岡 祐臣", grade: "A2", place: 5 },
    { name: "津", rno: 8, boat: 6, player: "竹田 和哉", grade: "A1", place: 1 },
  ],
  venues: [
    { name: "戸田", cells: [c(2, 58, 1), c(4, 58, 5), c(6, 58, 3, { refunded: true })] },
    { name: "浜名湖", cells: [c(1, 65, 6), c(2, 58, 2), c(7, 65, null, { remark: "失格" })] },
  ],
};

const BANNED = /数え|似た|ふつう|いつも/;

test("型1 早見表: 割合・締切・艇番・件数・断りが入り、禁止語と20歳の文言は無い", () => {
  const h = sheetHtml(sheetView);
  for (const s of ["12/21（月）", "144R中", ">47R<", "51", "15:20", "71", "16:14", "AI予想は結果を保証するものではありません"]) {
    assert.ok(h.includes(s), s);
  }
  assert.ok(h.includes('<span class="b">5</span>') && h.includes('<span class="b">6</span>'));
  assert.ok(h.includes("width:1080px"));
  assert.doesNotMatch(h, BANNED);
  assert.doesNotMatch(h, /20歳/);
});

test("型2 答え合わせ: 件数を求め直し、返還は除き、禁止語と20歳の文言は無い", () => {
  const h = answerHtml(answerView);
  // 返還1件を除く5レース。1号艇が1着なのは戸田2Rだけで、残り4レース（5着・6着・2着・着なし）は逃した
  assert.ok(h.includes("3件中2件"), "アラートは2件が3着以内");
  assert.ok(h.includes("5レース中4レース"), "返還を除いた5レース中、1着を逃したのは4");
  assert.ok(h.includes("完飛び3レース"));
  assert.ok(h.includes("返還のため除いています（1）"));
  for (const s of ["12/20（日）", "井口 佳典", "失格", "AI予想は結果を保証するものではありません"]) {
    assert.ok(h.includes(s), s);
  }
  assert.doesNotMatch(h, BANNED);
  assert.doesNotMatch(h, /20歳/);
});

test("会場名・選手名などの文字は HTML エスケープする", () => {
  const h = sheetHtml(sheetView);
  assert.ok(!h.includes("<script>"));
  assert.ok(h.includes("津&lt;script&gt;&amp;"));
  const a = answerHtml({ ...answerView, alerts: [{ ...answerView.alerts[0], player: '"<img onerror=1>"' }] });
  assert.ok(!a.includes("<img"));
  assert.ok(a.includes("&lt;img onerror=1&gt;"));
});

test("外部の読み込み（URL・フォント・画像）を含まない", () => {
  for (const h of [sheetHtml(sheetView), answerHtml(answerView)]) {
    assert.doesNotMatch(h, /https?:\/\/|<img|<link|@import|url\(/);
  }
});

test(
  "本番と同じ Chromium で撮ると幅 1080px、要の数字の下端が 1350px より上",
  { skip: process.platform !== "linux" && "Linux 専用（CI で実行）" },
  // 本物の Chromium を起こす試験どうしが並ぶと互いのブラウザを止めるので、1つずつ回す（realChromiumTestLock.js）
  () => withRealChromiumLock(async () => {
    const previous = process.env.VERCEL;
    process.env.VERCEL = "1";
    try {
      // 1つのブラウザで2枚目を撮ると、@sparticuz の Chromium が途中で終わる（CI で newPage・screenshot が落ちた）。
      // 本番の撮る口（screenshotHtml）と同じく、1枚ごとにブラウザを起動して閉じる
      const headless = createChromiumHeadless({ maxInspections: 2 });
      for (const [name, html] of [
        ["sheet", sheetHtml(sheetView)],
        ["answer", answerHtml(answerView)],
      ]) {
        const { png } = await headless.screenshotHtml({ html });
        const browser = await launchChromium();
        try {
          const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
          await page.setContent(html);
          await page.evaluate(() => document.fonts.ready);
          const m = await page.evaluate(() => ({
            width: document.documentElement.scrollWidth,
            keys: [...document.querySelectorAll("[data-key]")].map((e) => e.getBoundingClientRect().bottom),
          }));
          assert.equal(png.readUInt32BE(16), 1080, `${name}: 画像の幅`);
          assert.equal(m.width, 1080, `${name}: 横にはみ出さない`);
          assert.ok(m.keys.length > 0, `${name}: 要の数字の要素`);
          for (const b of m.keys) assert.ok(b < 1350, `${name}: 要の数字の下端 ${b}px`);
        } finally {
          await browser.close();
        }
      }
    } finally {
      if (previous === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previous;
    }
  }),
);
