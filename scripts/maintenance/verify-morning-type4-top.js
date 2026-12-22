// 朝の X 投稿の型4（優勝戦）で、AI の1着の見込みの1位を画面に出す丸めた % で比べ、1号艇と同じなら1号艇の文、上回れば1位の艇の文（オーナー 12/22）になる（scripts/lib/pure/morningPost.js）
// 丸めて同じ・0.1% だけ違って丸めが分かれる・1号艇が1位の3つを照らす。外部接続なし
import assert from "node:assert/strict";
import { buildMorningPost } from "../lib/pure/morningPost.js";
import { checkMorningPost } from "../lib/snsMorningPostCheck.js";

const URL = "https://www.boat-ai.jp/x/today?d=2026-12-22-m4";
const venueName = (c) => ({ 13: "尼崎" })[c];
const material = (p1, p3) => ({
  date: "2026-12-22", sendAt: "08:15", racesTotal: 144, races: [], alerts: [], rookies: [],
  yesterday: { date: "2026-12-21", complete: true, alerts: [], caution: [] },
  finals: [{
    race_id: "2026-12-22-13-12", venue: 13, rno: 12, start: "16:03", kind: "sg", title: "t",
    boats: [
      { boat: 1, name: "山下 大輝", grade: "A1", pWin: p1, meet: [] },
      { boat: 3, name: "塩田 北斗", grade: "A1", pWin: p3, meet: [] },
    ],
  }],
});
const lead = (p1, p3) => buildMorningPost(material(p1, p3), { type: 4, url: URL, venueName }).text.split("\n\n").slice(0, 2).join("\n\n");
const ONE = (p) =>
  `🏆 尼崎は今日が最終日。優勝戦の12R（16:03締切）、1号艇は山下 大輝 A1 です。\n\n龍神レーダーの AI が見る1着の見込みは、山下 大輝 A1 が${p}%です。6艇の見込みと今節の着順は画像に載せています。`;
const TOP = (p3, p1) =>
  `🏆 尼崎は今日が最終日。優勝戦の12R（16:03締切）、1号艇は山下 大輝 A1 ですが、AI の1着の見込みがいちばん高いのは3号艇の塩田 北斗 A1 です。\n\n` +
  `龍神レーダーの AI が見る1着の見込みは、塩田 北斗 A1 が${p3}%、1号艇の山下 大輝 A1 が${p1}%です。6艇の見込みと今節の着順は画像に載せています。`;

// 生の値は3号艇が上でも、丸めた % が同じ（30% と 30%）なら1号艇の文
assert.equal(lead(0.301, 0.304), ONE(30));
// 0.1% の差で丸めが分かれる（30% と 31%）なら1位の艇の文
assert.equal(lead(0.3045, 0.3055), TOP(31, 30));
// 長くなった1位の艇の文も投稿の検査を通る
assert.deepEqual(checkMorningPost(buildMorningPost(material(0.2, 0.31), { type: 4, url: URL, venueName }).text, { url: URL }), []);
// 1号艇が1位なら1号艇の文
assert.equal(lead(0.5, 0.3), ONE(50));

console.log("verify-morning-type4-top: OK");
