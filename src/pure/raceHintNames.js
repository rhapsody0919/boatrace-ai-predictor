/**
 * 龍神ヒント（BOA-1814）の数字の名前と、件数の文。数字には何の割合かを添え、件数は数えた条件まで書く。
 * label は値の名前（byCount が true の時は「何走で何勝」で、割合は画面がかっこで添える）
 */

const MARK = ["", "①", "②", "③", "④", "⑤", "⑥"];

/** 走がこれ未満の本人の値は、割合より回数を先に言う（30 は number-wording.md の灰の線。灰にはしない） */
const FEW_RUNS = 30;

const month = (d) => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月`;
const count = (n) => n.toLocaleString("ja-JP");

const isPerson = (c) => c.family === "person" || c.family === "person1";

// 「今日と同じ級（①A2・②A1）」
const sameGrades = (input) =>
  `今日と同じ級（①${input.boats[0].grade}・②${input.boats[1].grade}）`;

// 本人の値の条件と期間。風は静的な表、F持ちは出走履歴に F数がある期間、ほかは公式の期別成績の合算の期
function personCount(c, line, input, meta) {
  const boat = c.boats[0];
  const [from, to, what] = {
    wind: [meta.terms?.from, meta.terms?.to, `強い風の`],
    flying: [meta.flyingFrom, meta.terms?.to, ""],
    all: [
      input.boats[boat - 1].course?.from,
      input.boats[boat - 1].course?.to,
      "",
    ],
  }[line.condition ?? "all"];
  const held = line.condition === "flying" ? "F持ちで" : "";
  return `本人が${held}${boat}コースに入った${what}${count(line.cell[0])}走（${month(from)}〜${month(to)}）`;
}

function personName(c, line, input, meta) {
  const [n, x] = line.cell;
  const byCount = n < FEW_RUNS;
  const cond = { wind: "強い風の", flying: "F持ちの" }[line.condition] ?? "";
  return {
    label: byCount ? `${cond}${n}走で${x}勝` : `${MARK[c.boats[0]]}の1着`,
    byCount,
    countText: personCount(c, line, input, meta),
  };
}

// 静的な集計の行の、件数の文
const COUNT_OF = {
  flying: (c, input, n) =>
    `${sameGrades(input)}で、${MARK[c.boats[0]]}がF持ちの${n}レース`,
  wind: (c, input, n) =>
    `${sameGrades(input)}で、風5m以上の${input.venueName}の${n}レース`,
  front: (c, input, n) =>
    `${sameGrades(input)}で、イン屋がいた${c.local ? input.venueName : "全国"}の${n}レース`,
  venue: (c, input, n) =>
    `${sameGrades(input)}の${input.venueName}の${n}レース`,
  motor: (c, input, n) => {
    const boat = c.shown ?? c.boats[0];
    const rate = `モーターの2連率が${c.high ? "高い" : "低い"}${n}レース`;
    if (boat === 1) return `${sameGrades(input)}で、①の${rate}`;
    return `${MARK[boat]}が${input.boats[boat - 1].grade}で、${MARK[boat]}の${rate}`;
  },
};

/** c は候補、line は一言の関数が作った値（cell・condition） */
export function lineName(c, line, input, meta) {
  if (isPerson(c)) return personName(c, line, input, meta);
  const boat = c.shown ?? c.boats?.[0] ?? 1;
  const label = {
    flying: "外の艇の1着",
    motor: `${MARK[boat]}の1着`,
  }[c.family];
  return {
    label: label ?? "①の1着",
    byCount: false,
    countText: COUNT_OF[c.family](c, input, count(line.cell[0])),
  };
}
