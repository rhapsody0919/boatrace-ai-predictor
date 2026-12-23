// 毎朝の /today の X 投稿の本文（scripts/lib/pure/morningPost.js）が、引き渡しの4つの型の文に規則で選んだ値を入れた形になり、検査（snsMorningPostCheck.js）が崩れた本文を落とす（docs/design/morning-post-rebuild）
// 型1・型3 は全文を照らす。アラートは締切が送る時刻より後で早い順（型1 は名指しを先頭）、件数の決まり（0件の節を出さない・1か月未満は「デビューしたばかり」・1人の型3）、応援の一言の回り、picks。外部接続なし
import assert from "node:assert/strict";
import { CHEERS, buildMorningPost, cheerOf } from "../lib/pure/morningPost.js";
import { checkMorningPost } from "../lib/snsMorningPostCheck.js";

const V = { 2: "戸田", 6: "浜名湖", 7: "蒲郡", 9: "津", 11: "びわこ", 13: "尼崎", 21: "芦屋" };
const venueName = (c) => V[c];
const URL = "https://www.boat-ai.jp/x/today?d=2026-12-21-m1";
const id = (v, r) => `2026-12-21-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const race = (v, rno, start, pct, level, alertBoats = []) => ({ race_id: id(v, rno), venue: v, rno, start, pct, level, alertBoats });
const alert = (v, rno, start, boat, name) => ({ race_id: id(v, rno), venue: v, rno, start, boat, name, grade: "A1" });
const rookie = (racer_id, name, firstRunDate, v, rno, start, boat = 6) => ({
  racer_id, name, grade: "B2", firstRunDate, races: [{ race_id: id(v, rno), venue: v, rno, start, boat }],
});
const material = () => ({
  date: "2026-12-21", sendAt: "08:15", racesTotal: 144,
  races: [race(9, 3, "11:27", 82, "high", [5]), race(6, 4, "12:03", 65, "high", [5]), race(2, 4, "12:06", 65, "high", [6]), race(21, 3, "09:39", 43, "mid", [5])],
  alerts: [alert(21, 1, "08:05", 6, "早い 人"), alert(9, 3, "11:27", 5, "川原 祐明"), alert(21, 3, "09:39", 5, "芦屋 太郎"), alert(6, 4, "12:03", 5, "松田 大志郎"), alert(2, 4, "12:06", 6, "吉川 元浩")],
  rookies: [
    rookie(5501, "熊倉 幹太", "2025-12-01", 7, 8, "18:25"),
    rookie(5502, "倉持 幸太郎", "2026-11-15", 7, 1, "15:17"),
    rookie(5503, "中井 海仁", "2026-11-15", 13, 1, "10:41"),
    rookie(5504, "青島 凜汰郎", "2026-11-10", 11, 5, "12:17"),
  ],
  yesterday: {
    date: "2026-12-20", complete: true,
    alerts: [
      { race_id: "a", venue: 2, rno: 4, boat: 6, name: "井口 佳典", grade: "A1", rank: 2, excluded: false },
      { race_id: "b", venue: 2, rno: 9, boat: 6, name: "中澤 和志", grade: "A1", rank: 1, excluded: false },
      { race_id: "c", venue: 6, rno: 8, boat: 6, name: "青木 玄太", grade: "A1", rank: 4, excluded: false },
      { race_id: "d", venue: 2, rno: 6, boat: 5, name: "返還 艇", grade: "A1", rank: null, excluded: true },
    ],
    caution: [
      { race_id: "e", venue: 2, rno: 2, pct: 58, boat1Rank: 1, counted: true },
      { race_id: "f", venue: 2, rno: 4, pct: 58, boat1Rank: 5, counted: true },
      { race_id: "g", venue: 6, rno: 4, pct: 82, boat1Rank: 2, counted: true },
      { race_id: "h", venue: 2, rno: 6, pct: 58, boat1Rank: null, counted: false },
    ],
  },
  finals: [{ race_id: id(13, 12), venue: 13, rno: 12, start: "16:03", kind: "sg", title: "t", boats: [{ boat: 1, name: "山下 大輝", grade: "A1", pWin: 0.801, meet: [] }] }],
});
const rookieBlock = (cheer) =>
  [
    "🔰 今日走る新人（記録上のデビューから2年以内の4人）",
    "中井 海仁 B2 尼崎1R 6号艇 10:41締切（デビューから1か月）",
    "青島 凜汰郎 B2 びわこ5R 6号艇 12:17締切（デビューから1か月）",
    "倉持 幸太郎 B2 蒲郡1R 6号艇 15:17締切（デビューから1か月）",
    cheer,
  ].join("\n");
// 締めは断りとタグだけ（リンクは3行目の1回。オーナー 2026-12-23）
const close = (tags) => ["AI予想は結果を保証するものではありません", tags].join("\n");

// 型1（全文）。名指しの津3R を先頭、残りは締切が早い順（08:05 は送る前なので外す）
const t1 = buildMorningPost(material(), { type: 1, url: URL, venueName });
assert.equal(t1.text, [
  "おはようございます。津3R（11:27締切）が、今日いちばん1号艇が崩れやすいと出ています。\n🤖 5号艇の川原 祐明 A1 には、5・6号艇アラートAI予想も出ています\n👉 " + URL,
  "同じような勝率差の過去のレースでは、82%で1号艇が1着を逃しています。\n今日、崩れやすいと出たレースは3あります。全レースの割合と締切は画像の早見表にまとめました。",
  "🤖 5・6号艇アラートAI予想（今日は5件）\n津3R 5号艇 川原 祐明 A1 11:27締切\n芦屋3R 5号艇 芦屋 太郎 A1 09:39締切\n浜名湖4R 5号艇 松田 大志郎 A1 12:03締切",
  rookieBlock(CHEERS[0]),
  close("#ボートレース #ボートレース津"),
].join("\n\n"));
assert.deepEqual(checkMorningPost(t1.text, { url: URL }), []);
assert.ok(t1.picks.some((p) => p.race_id === id(9, 3) && p.boat_number === null), "名指しのレースを読み直す");
assert.ok(t1.picks.some((p) => p.race_id === id(13, 1) && p.boat_number === 6), "新人の艇を読み直す");
assert.equal(new Set(t1.picks.map((p) => `${p.race_id}:${p.boat_number}`)).size, t1.picks.length, "picks は重ならない");

// 型3（全文）。同じ1か月の3人、いちばん早いのは尼崎1R
const t3 = buildMorningPost(material(), { type: 3, url: URL, venueName });
assert.equal(t3.text, [
  "おはようございます。新人の中井 海仁 B2 が、今日尼崎1R（10:41締切）に走ります。今日走る新人は4人です。\n⚠️ 今日いちばん1号艇が崩れやすいと出たのは、津3R（11:27締切）\n👉 " + URL,
  "今日走る新人は、記録上のデビューから2年以内の4人です。全員のレースと締切は画像にまとめました。",
  ["🔰 デビューが新しい3人", "中井 海仁 B2 尼崎1R 6号艇 10:41締切", "青島 凜汰郎 B2 びわこ5R 6号艇 12:17締切", "倉持 幸太郎 B2 蒲郡1R 6号艇 15:17締切", CHEERS[0]].join("\n"),
  "🤖 5・6号艇アラートAI予想は今日5件。いちばん早い締切は芦屋3R（09:39）です。\n⚠️ 今日、1号艇が崩れやすいと出たレースは3。津3Rは82%です。",
  close("#ボートレース"),
].join("\n\n"));

// 型2: 返還・数えないレースを除く。結果の出た3レース、完飛び1
const t2 = buildMorningPost(material(), { type: 2, url: URL, venueName }).text;
assert.ok(t2.startsWith("おはようございます。昨日の5・6号艇アラートAI予想は、結果の出た3件のうち3着以内2件・4着以下1件でした。\n⚠️ 今日いちばん1号艇が崩れやすいと出たのは、津3R（11:27締切）\n👉 " + URL + "\n\n「1号艇が崩れやすい」と出したレースのうち、結果の出た3レースでは、2レースで1号艇が1着を逃し、1レースは1号艇が1着でした。1着を逃した2レースのうち1レースでは、1号艇は3着以内にも入っていません。1レースごとの結果は画像に載せています。"), t2);
assert.match(t2, /🤖 今日の 5・6号艇アラートAI予想は5件\n芦屋3R/);
assert.match(t2, /⚠️ 今日、1号艇が崩れやすいと出たレースは3。津3Rは82%です。/);

// 型4
const t4 = buildMorningPost(material(), { type: 4, url: URL, venueName }).text;
assert.ok(t4.startsWith("おはようございます。尼崎は今日が最終日。優勝戦の12R（16:03締切）の1号艇は山下 大輝 A1 です。\n⚠️ 今日いちばん1号艇が崩れやすいと出たのは、津3R（11:27締切）\n👉 " + URL + "\n\n龍神レーダーの AI が見る1着の見込みは、山下 大輝 A1 が80%です。"), t4);
assert.match(t4, /#ボートレース #ボートレース尼崎$/);
// 型4 で AI の1位が1号艇でない日（オーナーに見せていない案）
const upset = material();
upset.finals[0].boats = [{ boat: 1, name: "山下 大輝", grade: "A1", pWin: 0.2, meet: [] }, { boat: 3, name: "塩田 北斗", grade: "A1", pWin: 0.31, meet: [] }];
assert.ok(buildMorningPost(upset, { type: 4, url: URL, venueName }).text.startsWith("おはようございます。尼崎の優勝戦は12R（16:03締切）。\n🏆 龍神レーダーの AI が見る1着の見込みは、3号艇の塩田 北斗 A1 が31%で最も高く、1号艇の山下 大輝 A1 は20%\n👉 " + URL + "\n\n6艇の見込みと今節の着順は画像に載せています。"));

// 件数の決まり: アラート0件・新人0人は節ごと出さない。1か月未満は「デビューしたばかり」。新人1人の型3
const bare = buildMorningPost({ ...material(), alerts: [], rookies: [] }, { type: 1, url: URL, venueName }).text;
assert.ok(!bare.includes("🤖") && !bare.includes("🔰") && !bare.includes("号艇の"), bare);
const fresh = { ...material(), rookies: [rookie(5600, "新井 一", "2026-12-10", 13, 2, "11:00")] };
const f3 = buildMorningPost(fresh, { type: 3, url: URL, venueName }).text;
assert.ok(f3.startsWith("おはようございます。デビューしたばかりの新人・新井 一 B2 が、今日尼崎2R（11:00締切）に走ります。\n⚠️ 今日いちばん1号艇が崩れやすいと出たのは、津3R（11:27締切）\n👉 " + URL + "\n\n全員のレースと締切は画像にまとめました。\n\n🔰 今日走る新人（1人）"), f3);
assert.match(buildMorningPost(fresh, { type: 1, url: URL, venueName }).text, /（デビューしたばかり）/);
// 昨日の崩れやすいが0・アラート1件
const y1 = { ...material().yesterday, alerts: [material().yesterday.alerts[0]], caution: [] };
assert.match(buildMorningPost({ ...material(), yesterday: y1 }, { type: 2, url: URL, venueName }).text, /^おはようございます。昨日の5・6号艇アラートAI予想は、結果の出た1件で、2着でした。\n.*\n👉 .*\n\n🤖/);
assert.throws(() => buildMorningPost({ ...material(), rookies: [] }, { type: 3, url: URL, venueName }), RangeError);

// 応援の一言: 12/21 が1番、日ごとに次、5日で一巡、前の日にも回る
assert.equal(cheerOf("2026-12-21"), CHEERS[0]);
assert.equal(cheerOf("2026-12-22"), CHEERS[1]);
assert.equal(cheerOf("2026-12-26"), CHEERS[0]);
assert.equal(cheerOf("2026-12-20"), CHEERS[4]);

// 検査: 番号つきの行・断りの欠け・リンクの欠け・値の欠け・禁止表現・長さの超え
const bad = (text) => checkMorningPost(text, { url: URL });
assert.ok(bad(t1.text.replace("津3R 5号艇", "1. 津3R 5号艇")).includes("numbered_line"));
assert.ok(bad(t1.text.replace("AI予想は結果を保証するものではありません", "")).includes("no_disclaimer"));
assert.ok(bad(t1.text.replace(URL, "")).includes("no_link"));
assert.ok(bad(`${t1.text} undefined`).includes("missing_value"));
assert.ok(bad(`${t1.text} 鉄板`).includes("banned_phrase"));
assert.ok(bad(t1.text + "あ".repeat(12600)).includes("weighted_text_invalid"));

console.log("verify-morning-post-body: OK");
