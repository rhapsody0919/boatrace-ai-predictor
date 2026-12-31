/**
 * 龍神ヒント（BOA-1814）の数字の名前と、件数の文。数字には何の割合かを添え、件数は数えた条件まで書く。
 * label は値の名前、countText は件数の文
 */

import { PICK_LINES } from "./raceHintPick.js";

const MARK = ["", "①", "②", "③", "④", "⑤", "⑥"];

/** 走がこれ未満の本人の値は、件数の行に何勝かも書く（30 は number-wording.md の灰の線。灰にはしない） */
const FEW_RUNS = 30;

const month = (d) => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月`;
const count = (n) => n.toLocaleString("ja-JP");

const isPerson = (c) => c.family === "person" || c.family === "person1";

// 件数の文は「項目 / 項目 / 件数」で書く。級は、今日と同じ級で数えたことが分かる形にする
const sameGrade = (who) => `${who}のレース`;
const grades = (input) =>
  sameGrade(`①${input.boats[0].grade}・②${input.boats[1].grade}`);
const items = (...list) => list.filter(Boolean).join(" / ");

// 本人の件数の文: コース・走数と、合算した公式の期
function personCount(c, line, input) {
  const { from, to } = input.boats[c.boats[0] - 1].course ?? {};
  const [n, x] = line.cell;
  const wins = n < FEW_RUNS ? `${x}勝` : "";
  const runs = `${count(n)}走${wins}（${month(from)}〜${month(to)}）`;
  return items("本人", `${c.boats[0]}コース`, runs);
}

// 今日の条件の本人の成績。期間は、風が静的な表の期、F持ちが出走履歴に F数がある期間
function condText({ key, n, x }, meta) {
  const [from, to, name] = {
    wind: [meta.terms?.from, meta.terms?.to, "風5m以上"],
    flying: [meta.flyingFrom, meta.to, "F持ち"],
  }[key];
  return `${name} ${count(n)}走${x}勝（${month(from)}〜${month(to)}）`;
}

// 静的な集計の行の、件数の文。全国の集計には「全国」と書く
const COUNT_OF = {
  flying: (c, input, n) =>
    items("全国", grades(input), `${MARK[c.boats[0]]}F持ち`, `${n}レース`),
  wind: (c, input, n) =>
    items(input.venueName, grades(input), "風5m以上", `${n}レース`),
  front: (c, input, n) =>
    items(
      c.local ? input.venueName : "全国",
      grades(input),
      "イン屋あり",
      `${n}レース`,
    ),
  venue: (c, input, n) => items(input.venueName, grades(input), `${n}レース`),
  motor: (c, input, n) => {
    const boat = c.shown ?? c.boats[0];
    const who =
      boat === 1
        ? grades(input)
        : sameGrade(`${MARK[boat]}${input.boats[boat - 1].grade}`);
    const than = `他の5艇の平均より${PICK_LINES.motorBand}ポイント以上`;
    const rate = `${MARK[boat]}のモーター2連率が${than}${c.high ? "高い" : "低い"}`;
    return items("全国", who, rate, `${n}レース`);
  },
};

// 値の呼び方。F持ちの外の艇は、その艇より外の艇番を書く
function labelOf(c, input) {
  if (isPerson(c)) return `${input.boats[c.boats[0] - 1].name}の1着率`;
  const boat = c.shown ?? c.boats?.[0] ?? 1;
  if (c.family === "flying") return `${MARK[boat + 1]}〜⑥の誰かが1着`;
  return `${c.family === "motor" ? MARK[boat] : "①"}の1着率`;
}

/** c は候補、line は一言の関数が作った値（cell・conds） */
export function lineName(c, line, input, meta) {
  return {
    label: labelOf(c, input),
    countText: isPerson(c)
      ? personCount(c, line, input)
      : COUNT_OF[c.family](c, input, count(line.cell[0])),
    ...(line.conds && {
      conds: line.conds.map((x) => condText(x, meta)),
    }),
  };
}
