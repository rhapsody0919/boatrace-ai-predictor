// 毎朝の /today の X 投稿の先頭3行（1行目: 挨拶＋型の主役、2行目: 今日の要点、3行目: 「👉 URL」だけ）が、
// タイムラインの「さらに表示」の前に見える範囲（折り返し6行・全角換算135字）に収まり、型ごとの札のリンクが3行目にあり、リンクが本文に1回だけ出る（scripts/lib/pure/morningPost.js）。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAD_MAX_ROWS, HEAD_MAX_WIDTH, buildMorningPost, headRows, headWidth } from "../lib/pure/morningPost.js";
import { checkMorningPost } from "../lib/snsMorningPostCheck.js";

const V = { 2: "戸田", 6: "浜名湖", 11: "びわこ", 13: "尼崎" };
const venueName = (c) => V[c];
const D = "2026-12-23";
const id = (v, r) => `${D}-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const race = (v, rno, start, pct, level, alertBoats = []) => ({ race_id: id(v, rno), venue: v, rno, start, pct, level, alertBoats });
const alert = (v, rno, start, boat, name) => ({ race_id: id(v, rno), venue: v, rno, start, boat, name, grade: "A1" });
const rookie = (n, name, first, v, rno, start) => ({ racer_id: n, name, grade: "B2", firstRunDate: first, races: [{ race_id: id(v, rno), venue: v, rno, start, boat: 6 }] });
const yAlert = (rank) => ({ race_id: `y${rank}`, venue: 2, rno: 1, boat: 6, name: "x", grade: "A1", rank, excluded: false });
const material = () => ({
  date: D, sendAt: "08:15", racesTotal: 144,
  races: [race(11, 3, "11:16", 82, "high", [5]), race(6, 4, "12:03", 65, "high", [5])],
  alerts: [alert(11, 3, "11:16", 5, "川原 祐明"), alert(6, 4, "12:03", 5, "松田 大志郎")],
  rookies: [rookie(1, "青島 凜汰郎", "2026-11-10", 11, 1, "10:41"), rookie(2, "倉持 幸太郎", "2026-11-15", 6, 1, "15:17"), rookie(3, "中井 海仁", "2026-11-15", 13, 1, "10:41")],
  yesterday: {
    date: "2026-12-22", complete: true,
    alerts: [...Array(16).fill(2), ...Array(5).fill(5)].map(yAlert),
    caution: [{ race_id: "e", venue: 2, rno: 2, pct: 58, boat1Rank: 1, counted: true }],
  },
  finals: [{ race_id: id(13, 12), venue: 13, rno: 12, start: "15:43", kind: "sg", title: "t", boats: [{ boat: 1, name: "山下 大輝", grade: "A1", pWin: 0.801, meet: [] }] }],
});
const upset = () => {
  const m = material();
  m.finals[0].boats = [{ boat: 1, name: "山下 大輝", grade: "A1", pWin: 0.2, meet: [] }, { boat: 3, name: "塩田 北斗", grade: "A1", pWin: 0.31, meet: [] }];
  return m;
};
const one = () => ({ ...material(), rookies: [rookie(1, "青島 凜汰郎", "2026-11-10", 11, 1, "10:41")] });
const CASES = [
  ["型1", material(), 1], ["型2", material(), 2], ["型3", material(), 3], ["型3 新人1人", one(), 3], ["型4", material(), 4], ["型4 AI の1位が1号艇でない日", upset(), 4],
];
const urlOf = (type) => `https://www.boat-ai.jp/x/today?d=${D}-m${type}`;

for (const [name, m, type] of CASES) {
  test(`${name}: 先頭3行は挨拶＋主役・要点・リンクだけで、見える範囲（${HEAD_MAX_ROWS}行・${HEAD_MAX_WIDTH}字）に収まる`, () => {
    const url = urlOf(type);
    const { text } = buildMorningPost(m, { type, url, venueName });
    const lines = text.split("\n");
    assert.ok(lines[0].startsWith("おはようございます。"), "1行目は挨拶で始まる");
    assert.ok(lines[0].length > "おはようございます。".length + 5, "挨拶だけの行にしない");
    const linkAt = lines.indexOf(`👉 ${url}`);
    assert.ok(linkAt === 1 || linkAt === 2, "リンクは2行目（2行目が無い日は1行目の次）で、前置きがない");
    assert.equal(text.split(url).length - 1, 1, "リンクは1回だけ");
    assert.ok(headRows(text) <= HEAD_MAX_ROWS, `折り返し ${headRows(text)} 行`);
    assert.ok(headWidth(text) <= HEAD_MAX_WIDTH, `幅 ${headWidth(text)}`);
    assert.deepEqual(checkMorningPost(text, { url }), []);
  });
}

test("2行目が無い日（型1でアラートも新人も無い）: 先頭は挨拶＋主役の1文と「👉 URL」の2行で、6行・幅135以内", () => {
  const m = { ...material(), alerts: [], rookies: [] };
  const url = urlOf(1);
  const { text } = buildMorningPost(m, { type: 1, url, venueName });
  const lines = text.split("\n");
  assert.ok(lines[0].startsWith("おはようございます。"));
  assert.equal(lines[1], `👉 ${url}`);
  assert.ok(headRows(text) <= HEAD_MAX_ROWS && headWidth(text) <= HEAD_MAX_WIDTH);
  assert.deepEqual(checkMorningPost(text, { url }), []);
});

test("幅・行数の数え方: 全角1・半角0.5・URL14、折り返しも1行に数える、4行目以降は数えない", () => {
  assert.equal(headWidth("あい\n12\nhttps://x.test/a\n" + "あ".repeat(100)), 2 + 1 + 14);
  assert.equal(headRows(`${"あ".repeat(21)}\n${"あ".repeat(22)}\nあ`), 1 + 2 + 1);
  assert.ok(headRows(`${"あ".repeat(80)}\n${"あ".repeat(40)}\nhttps://x.test/a`) > HEAD_MAX_ROWS);
});
