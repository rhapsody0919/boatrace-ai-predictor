/**
 * 龍神ヒント（BOA-1814）の数字の名前と、件数の文。数字には何の割合かを添え、件数は数えた条件まで書く。
 * label は値の名前（byCount が true の時は「何走で何勝」で、割合は画面がかっこで添える）
 */

const MARK = ["", "①", "②", "③", "④", "⑤", "⑥"];

/** 走がこれ未満の本人の値は、件数の行に何勝かも書く（30 は number-wording.md の灰の線。灰にはしない） */
const FEW_RUNS = 30;

const month = (d) => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月`;
const count = (n) => n.toLocaleString("ja-JP");

const isPerson = (c) => c.family === "person" || c.family === "person1";

// 「今日と同じ級（①A2・②A1）」
const sameGrades = (input) =>
  `今日と同じ級（①${input.boats[0].grade}・②${input.boats[1].grade}）`;

// 本人の件数の文: 条件・コース・走数と、数えた期間。風は静的な表、F持ちは出走履歴に F数がある期間、
// ほかは公式の期別成績の合算の期
function personCount(c, line, input, meta) {
  const course = input.boats[c.boats[0] - 1].course;
  const [from, to, cond] = {
    wind: [meta.terms?.from, meta.terms?.to, "風5m以上で"],
    flying: [meta.flyingFrom, meta.terms?.to, "F持ちで"],
    all: [course?.from, course?.to, ""],
  }[line.condition ?? "all"];
  const [n, x] = line.cell;
  const wins = n < FEW_RUNS ? `で${x}勝` : "";
  return `本人が${cond}${c.boats[0]}コースに入った${count(n)}走${wins}（${month(from)}〜${month(to)}）`;
}

// 静的な集計の行の、件数の文。全国の集計には「全国」と書く
const COUNT_OF = {
  flying: (c, input, n) =>
    `${sameGrades(input)}で、${MARK[c.boats[0]]}がF持ちの全国の${n}レース`,
  wind: (c, input, n) =>
    `${sameGrades(input)}で、風5m以上の${input.venueName}の${n}レース`,
  front: (c, input, n) =>
    `${sameGrades(input)}で、イン屋がいた${c.local ? input.venueName : "全国"}の${n}レース`,
  venue: (c, input, n) =>
    `${sameGrades(input)}の${input.venueName}の${n}レース`,
  motor: (c, input, n) => {
    const boat = c.shown ?? c.boats[0];
    const rate = `モーター2連率が${c.high ? "高い" : "低い"}全国の${n}レース`;
    if (boat === 1) return `${sameGrades(input)}で、①の${rate}`;
    return `${MARK[boat]}が${input.boats[boat - 1].grade}で、${MARK[boat]}の${rate}`;
  },
};

// 値の呼び方。F持ちの外の艇は、その艇より外の艇番を書く
function labelOf(c, input) {
  if (isPerson(c)) return `${input.boats[c.boats[0] - 1].name}の1着率`;
  const boat = c.shown ?? c.boats?.[0] ?? 1;
  if (c.family === "flying") return `${MARK[boat + 1]}〜⑥の1着率`;
  return `${c.family === "motor" ? MARK[boat] : "①"}の1着率`;
}

/** c は候補、line は一言の関数が作った値（cell・condition） */
export function lineName(c, line, input, meta) {
  return {
    label: labelOf(c, input),
    countText: isPerson(c)
      ? personCount(c, line, input, meta)
      : COUNT_OF[c.family](c, input, count(line.cell[0])),
  };
}
