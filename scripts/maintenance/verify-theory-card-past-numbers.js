/**
 * verify-theory-card-past-numbers.js - セオリーカード TC-T1・T2・T3・T5・T9 が過去の数字（件数つき）を出し、「準備中」に戻らない（BOA-1815）
 *
 * 期待値は data/analysis/theory-cards/ の results.json・weight-venue.json（2026-12-29 に測った値、scripts/analysis/theory-cards/by-*.sql）の写し。
 * 画面が使う theoryCard を呼んで見る。数え直して値を変えるときは、この試験も同じ PR で直す
 *
 * 実行: node scripts/maintenance/verify-theory-card-past-numbers.js
 */
import assert from "node:assert/strict";
import { theoryCard } from "../../src/utils/assistTheory.js";

/** 段落ごとの [頭（何の率か）, 率を出る順に]。件数は1回だけ（inline でないカードは最後の段落にまとめる） */
const EXPECTED = {
  // 順は 向かい風4m以上・風速1m以下か横風・追い風4m以上
  "TC-T1": {
    rates: [
      [
        "全24場。コースは本番の進入。4〜6コースのどれかがまくりかまくり差しで1着",
        "16.7 12.9 13.0",
      ],
    ],
    counts: "50,778 181,494 50,442",
  },
  // 順は 追い風4m以上・風速1m以下か横風・向かい風4m以上
  "TC-T2": {
    rates: [
      ["全24場。コースは本番の進入。2コースの差しで1着", "11.1 8.4 7.9"],
      ["3コースの差しで1着", "1.8 1.4 1.6"],
      ["1コースが1着", "50.1 57.5 51.7"],
    ],
    counts: "50,442 181,494 50,778",
  },
  // 順は 満潮・干潮・それ以外
  "TC-T3": {
    rates: [
      ["1コースが1着", "56.2 55.2 55.3"],
      ["差しで1着", "13.0 13.6 13.4"],
      ["まくりで1着", "14.5 14.6 14.7"],
    ],
    counts: "15,811 18,914 178,485",
  },
  // まくりはチルト −0.5・0・+0.5・+1度以上、5・6着は4コースと6コースの0度・+1度以上
  "TC-T5": {
    rates: [
      ["まくりで1着", "2.8 3.2 5.0 7.7"],
      ["5・6着", "32.2 28.4 59.6 52.0"],
    ],
    counts: "31,165 45,990 3,872 1,112 9,367 190 8,946 421",
    inline: true, // 件数は率の横に付ける
  },
  // 順は 軽い・重い・その間。単位は秒（6艇の平均との差）
  "TC-T9": {
    rates: [
      ["直線の展示タイム", "0.030 0.037 0.000"],
      ["まわり足の展示タイム", "0.069 0.016 0.004"],
    ],
    counts: "4,722 4,097 66,283 5,435 4,673 77,204",
    value: /(\d\.\d{3})秒/g,
    inline: true,
  },
};

for (const [
  id,
  { rates, counts, inline, value = /(\d+\.\d)%/g },
] of Object.entries(EXPECTED)) {
  const card = theoryCard(id, {});
  assert.ok(card.meas, `${id}: 過去レースの傾向が無い（「準備中」になる）`);
  const { notes } = card.meas;
  rates.forEach(([head, values], i) => {
    assert.ok(
      notes[i]?.startsWith(head),
      `${id}: ${i + 1}段落目の頭が「${head}」でない`,
    );
    const found = [...notes[i].matchAll(value)].map((m) => m[1]);
    assert.equal(found.join(" "), values, `${id}: 「${head}」の率`);
  });
  const last = notes.at(-1);
  const text = notes.join("\n");
  const countsIn = inline ? text : last;
  let from = 0;
  for (const n of counts.split(" ")) {
    const at = countsIn.indexOf(n, from);
    assert.ok(at >= 0, `${id}: 母数 ${n} が無い`);
    assert.equal(text.split(n).length, 2, `${id}: 母数 ${n} が2回以上出る`);
    from = at + n.length;
  }
  assert.ok(/20\d\d年\d+月/.test(last), `${id}: 期間が無い`);
  assert.equal(card.prepNote, null, `${id}: 「まだ無い」の注が残っている`);
}

const tide = theoryCard("TC-T3", {});
assert.ok(
  tide.likely.endsWith("この形になっていない"),
  "TC-T3: 通説と数字が合わないことをつなぐ文が無い",
);
for (const v of ["江戸川", "大村", "丸亀", "福岡"])
  assert.ok(tide.meas.notes.join().includes(v), `TC-T3: 会場名 ${v} が無い`);

console.log(
  `OK: セオリーカード ${Object.keys(EXPECTED).length} 枚の過去の数字`,
);
