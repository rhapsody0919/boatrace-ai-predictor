// /today の下書きの Slack の知らせが通に分かれ、本文・返信の通が頭の行・札・URL なしで、そのままコピーして貼れる形になる（snsTodayNotice.js）
// 返信なしの日は返信の通が無い、画像なしの日は画像の通が無い、X を開く Intent のリンクは本文を URL エンコードして付き長すぎれば付かない、通は直列に順に送られ途中の失敗は残りを止めない。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAD_MAX_ROWS } from "../lib/pure/morningPost.js";
import {
  INTENT_URL_MAX,
  buildNoticeMessages,
  composeBody,
  sendInOrder,
  xIntentUrl,
} from "../lib/snsTodayNotice.js";

const base = {
  date: "2026-12-23",
  head: "今日の投稿の下書きができたが、X は個別承認なので送らない",
  slotNote: null,
  bFallback: null,
  imageMissing: null,
  caption: "今朝の注目レース\n① 戸田 3R & 5R\n#ボートレース",
  reply: null,
  images: ["https://example.test/sig/a.png?x=1&y=2"],
};

test("本文の通は本文そのまま（頭の行・札・URL を混ぜず前後の空行もない）", () => {
  const m = buildNoticeMessages({ ...base, caption: "\n本文\n" });
  assert.equal(m[1], "本文");
  const [head, body] = buildNoticeMessages(base);
  assert.ok(head.startsWith("SNS /today（2026-12-23）:"));
  assert.equal(body, base.caption);
  assert.ok(!body.includes("SNS /today") && !body.includes("画像"));
});

test("返信なしの日は返信の通が無く、ありの日は返信の文だけの通が本文の次に来る", () => {
  const none = buildNoticeMessages(base);
  assert.equal(none.length, 3); // 説明・本文・画像
  assert.ok(!none[0].includes("（自分への返信）"));
  const reply =
    "今日の一覧はこちら：https://www.boat-ai.jp/x/today?d=2026-12-23-a";
  const m = buildNoticeMessages({ ...base, reply });
  assert.equal(m[2], reply);
  assert.ok(m[0].includes("（自分への返信）"));
  assert.ok(!m[2].includes("（自分への返信）"));
  assert.equal(m[3], base.images[0]);
});

test("画像なしの日は画像の通が無く、説明に理由が出る", () => {
  const m = buildNoticeMessages({
    ...base,
    images: [null],
    imageMissing: "撮れず",
  });
  assert.equal(m.length, 2);
  assert.ok(m[0].includes("画像なし") && m[0].includes("撮れず"));
  assert.ok(!m[0].includes("画像は下の URL"));
});

test("画像は1枚1通で URL だけ", () => {
  const m = buildNoticeMessages({
    ...base,
    images: ["https://a.test/1", null, "https://a.test/2"],
  });
  assert.deepEqual(m.slice(2), ["https://a.test/1", "https://a.test/2"]);
});

test("Intent のリンクは本文を URL エンコードし、Slack のリンク記法を壊す文字を含まない", () => {
  const url = xIntentUrl(base.caption);
  assert.ok(url.startsWith("https://x.com/intent/tweet?text="));
  assert.equal(decodeURIComponent(url.split("text=")[1]), base.caption);
  assert.ok(!/[<>|& \n]/.test(url));
  assert.ok(buildNoticeMessages(base)[0].includes(`<${url}|`));
});

test("本文が長すぎて URL が上限を超えるときはリンクを付けず、コピーして貼るよう書く", () => {
  const long = "あ".repeat(INTENT_URL_MAX);
  assert.equal(xIntentUrl(long), null);
  const [head] = buildNoticeMessages({ ...base, caption: long });
  assert.ok(!head.includes("x.com/intent"));
  assert.ok(head.includes("リンクは付けない"));
});

test("挨拶を足す1か所（composeBody）は今は本文をそのまま返す", () => {
  assert.equal(composeBody("本文"), "本文");
});

test("通を順に直列で送り、途中の失敗は残りを止めず、失敗を呼び元へ返す", async () => {
  const log = [];
  const errors = [];
  const notify = async (t) => {
    log.push(`start:${t}`);
    await new Promise((r) => setTimeout(r, t === "a" ? 20 : 0));
    if (t === "b") throw new Error("HTTP 500");
    log.push(`end:${t}`);
  };
  const sent = await sendInOrder(notify, ["a", "b", "c"], (n, total, e) =>
    errors.push([n, total, e.message]),
  );
  assert.deepEqual(log, ["start:a", "end:a", "start:b", "start:c", "end:c"]);
  assert.deepEqual(errors, [[2, 3, "HTTP 500"]]);
  assert.equal(sent, 2);
});

test("朝の本文の先頭が見える行数を超えた日だけ、説明の通に注意を1行出す（本文の通は変わらない）", () => {
  const over = buildNoticeMessages({ ...base, headRows: HEAD_MAX_ROWS + 1 });
  assert.ok(over[0].includes(`先頭が ${HEAD_MAX_ROWS + 1} 行`) && over[0].includes("さらに表示"));
  assert.equal(over[1], base.caption);
  for (const headRows of [null, HEAD_MAX_ROWS]) {
    assert.ok(!buildNoticeMessages({ ...base, headRows })[0].includes("さらに表示"));
  }
});
