/**
 * 龍神ヒント（BOA-1814）の一言。候補（raceHintPick.js）を、ファンの言葉の1文と根拠の値にする。
 * 「〜やすい」「得意」「苦戦」は差を言える所まで来た時だけ（docs/knowledge/number-wording.md の「言える」）。
 * 来ていなければ過去の記録の事実の文にする。原因・今日の結果・買い目は書かない。
 */
import {
  PICK_LINES,
  pickRaceHints,
  rateOf,
  thinHints,
} from "./raceHintPick.js";
import { lineName } from "./raceHintNames.js";
import { lossLine, pairBasis } from "./raceHintLoss.js";

/**
 * 言い切る線。z は比べた本数が多いので 3（1.96 より高くする）、レース数 200、差3ポイントはどれも目安（根拠なし）。
 * 選手は走が少ないので 30走（number-wording.md の灰の線）と 5ポイント・z 3（目安）。
 * cond は条件つき（F持ち・風5m以上・1コースを取られた）の値を使う走数の下限（目安）
 */
export const SAY_LINES = Object.freeze({
  z: 3,
  races: 200,
  diff: 0.03,
  clear: 0.05,
  runs: 30,
  personDiff: 0.05,
  cond: 10,
  // 半分。「得意」「勝ちやすい」はこれを超える（得意はちょうども）、「負けやすい」はこれに届かない割合だけ
  often: 0.5,
  lost: 0.5,
  // 会場の値は、これ未満のレース数では行を出さない（目安・根拠なし）
  venueMin: 10,
});

const MARK = ["", "①", "②", "③", "④", "⑤", "⑥"];

// 割合の差。線ちょうどの組（60% 対 55%）が浮動小数の誤差で線の下にならないよう、先に丸める
const gap = (a, b) => Math.round((a - b) * 1e9) / 1e9;

/** 2つのセルの割合の差の z（プールした2標本） */
function zTwo([n1, x1], [n2, x2]) {
  if (!n1 || !n2) return 0;
  const p = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se ? (x1 / n1 - x2 / n2) / se : 0;
}

/** 会場・全国の集計の向き: up/down は差を言える、more/less は過去の事実、flat は差が小さい */
export function cellVerdict(cell, base) {
  const d = gap(rateOf(cell), rateOf(base));
  if (Math.abs(d) < SAY_LINES.diff) return "flat";
  const sure =
    cell[0] >= SAY_LINES.races &&
    base[0] >= SAY_LINES.races &&
    Math.abs(zTwo(cell, base)) >= SAY_LINES.z;
  if (d > 0) return sure ? "up" : "more";
  return sure ? "down" : "less";
}

/** 本人の割合と級の平均: strong/weak は得意・苦戦、above/below は過去の事実、even は平均くらい */
export function personVerdict([n, x], p0) {
  const d = gap(x / n, p0);
  if (Math.abs(d) < SAY_LINES.personDiff) return "even";
  const z = (x - n * p0) / Math.sqrt(n * p0 * (1 - p0));
  const sure = n >= SAY_LINES.runs && Math.abs(z) >= SAY_LINES.z;
  if (d > 0) return sure ? "strong" : "above";
  return sure ? "weak" : "below";
}

// 差を言えない比べは過去形（今の傾向とは言わない）
const past = (verdict) =>
  verdict === "up" || verdict === "more" ? "多かった" : "少なかった";

// 「勝ちやすい」「負けやすい」は、差を言えて 5ポイント以上の時だけ（目安・根拠なし）
const clearly = (verdict, cell, base) =>
  (verdict === "up" || verdict === "down") &&
  Math.abs(gap(rateOf(cell), rateOf(base))) >= SAY_LINES.clear;

// 「勝ちやすい」は半分を超える時だけ、「負けやすい」は半分に届かない時だけ（目安・根拠なし）
const easy = ({ cell, base }) => {
  const verdict = cellVerdict(cell, base);
  if (!clearly(verdict, cell, base)) return null;
  if (verdict === "down")
    return rateOf(cell) < SAY_LINES.lost ? "①が負けやすい" : null;
  return rateOf(cell) > SAY_LINES.often ? "①が勝ちやすい" : null;
};

// 全国の集計の行は、文の頭で全国の値だと分かるようにする
function flyingLine(c) {
  const v = cellVerdict(c.cell, c.base);
  const k = c.boats[0];
  const head = `全国では、${MARK[k]}がF持ち`;
  const outer = `${MARK[k + 1]}〜⑥`;
  let text = `${head}だと${outer}の1着が${past(v)}`;
  if (v === "flat") text = `${head}でも${outer}の1着はほぼ同じだった`;
  if (
    v === "up" &&
    clearly(v, c.cell, c.base) &&
    rateOf(c.cell) > SAY_LINES.often
  )
    text = `${head}だと、${outer}の誰かが勝つ方が多かった`;
  return { text, refLabel: "Fなし", scope: "全国" };
}

// ①の1着の割合を、条件のある時とない時で比べる一言。where は「風5m以上の浜名湖では、」のような文の前半
function conditionOne(c, where) {
  const v = cellVerdict(c.cell, c.base);
  if (v === "flat") return `${where}①の1着はほぼ同じだった`;
  return `${where}${easy(c) ?? `①の1着が${past(v)}`}`;
}

function windLine(c, input) {
  const name = input.venueName;
  const text = conditionOne(c, `風5m以上の${name}では、`);
  return { text, refLabel: "風すべて", scope: name };
}

function frontLine(c, input) {
  const scope = c.local ? input.venueName : "全国";
  // 全国は「全国では、」の後に読点を重ねない
  const where = c.local
    ? `${scope}でイン屋がいる時は、`
    : "全国では、イン屋がいる時は";
  const text = conditionOne(c, where);
  return { text, refLabel: "いない時", scope };
}

// 件数が少ない会場の値は、並みとも多い少ないとも言わず、レース数と値だけ
function venueText(c, name) {
  if (c.cell[0] < SAY_LINES.races)
    return `${name}の①、${c.cell[0]}レースで1着率${(100 * rateOf(c.cell)).toFixed(1)}%`;
  const v = cellVerdict(c.cell, c.base);
  const word = easy(c);
  if (word) return `${name}は、${word}`;
  if (v === "flat") return `${name}は、①の1着が全国とほぼ同じだった`;
  const than = `${name}は、①の1着が全国より`;
  return `${than}${past(v)}`;
}

function venueLine(c, input) {
  const name = input.venueName;
  return { text: venueText(c, name), refLabel: "同じ級の全国", scope: name };
}

function motorText(c, v) {
  const head = `全国では、モーター2連率が${c.high ? "高い" : "低い"}${MARK[c.shown ?? c.boats[0]]}`;
  return v === "flat"
    ? `${head}の1着は、ほぼ同じだった`
    : `${head}は1着が${past(v)}`;
}

// 値は全国の、c.shown の艇の枠（高い艇がいくつあっても1艇の枠と級）
function motorLine(c) {
  const v = cellVerdict(c.cell, c.base);
  return {
    text: motorText(c, v),
    refLabel: "モーターすべて",
    scope: "全国",
    shownBoat: c.shown ?? c.boats[0],
  };
}

// 直近3期の風5m以上の [走, 1着]。表は10走以上のコースだけを持つ
function windRuns(data, id, course) {
  const list = data.wind[id] ?? [];
  const i = list.findIndex((v, k) => k % 3 === 0 && v === course);
  return i < 0 ? null : [list[i + 1], list[i + 2]];
}

// 本人の今日の条件。F持ちの時（走が足りる時）、次に風5m以上
function condition(c, input, data, lead) {
  const boat = c.boats[0];
  const b = input.boats[boat - 1];
  if (b.flying && lead !== "wind" && b.fRuns?.n >= SAY_LINES.cond)
    return {
      key: "flying",
      cell: [b.fRuns.n, b.fRuns.x],
      base: `gcourseF|${b.grade}|${boat}`,
      when: "F持ちだと",
      even: "F持ちでも",
      of: "F持ちの",
      ref: "F持ちの",
    };
  const wind = windRuns(data, b.id, boat);
  if (input.windSpeed >= PICK_LINES.strongWind && wind)
    return {
      key: "wind",
      cell: wind,
      base: `gcourseW|${b.grade}|${boat}`,
      when: "強い風だと",
      even: "強い風でも",
      of: "強い風の",
      ref: "風5m以上の",
    };
  return null;
}

// 2枚目の頭の「ただ、」は、1枚目と①への向きが逆で、差が5ポイント以上の時だけ。条件つきの1枚目には同じ条件で数えた値に限る
// 前付けの1枚目の後ろには、同じ条件の本人の値が無いので「ただ、」を付けない
const SAME_CONDITION = { wind: "wind", flying: "flying", front: null };
function against(c, cond, rate, p0, lead) {
  if (
    !lead ||
    lead.family === "motor" ||
    Math.abs(gap(rate, p0)) < SAY_LINES.personDiff
  )
    return false;
  const toOne = (c.boats[0] === 1 ? 1 : -1) * Math.sign(rate - p0);
  if (!lead.toOne || toOne === lead.toOne) return false;
  return (
    !(lead.family in SAME_CONDITION) ||
    cond?.key === SAME_CONDITION[lead.family]
  );
}

// 本人の一言。線に届かない段は、級の平均と比べて多め・少なめと言う。「得意」は半分以上の時だけ。
// 「平均くらい」は1コースだけで言い、2〜6コースは言い切らずに走数と勝った数を書く
const counted = ([n, x]) => `${n}走${x}勝`;

function laneText(name, course, grade, verdict, cell) {
  const rate = rateOf(cell);
  if (verdict === "even")
    return course === 1
      ? `${name}の1コースは、${grade}の平均くらいだった`
      : `${name}は${course}コースで${counted(cell)}`;
  if (verdict === "weak") return `${name}は${course}コースで苦戦`;
  const often = rate >= SAY_LINES.often;
  if (verdict === "strong" && often) return `${name}は${course}コースが得意`;
  if (verdict === "above" && often)
    return `${name}は${course}コースでよく勝っている`;
  const than = `${name}は${course}コースの1着が${grade}の平均より`;
  if (verdict === "strong") return `${than}多かった`;
  return `${than}${verdict === "below" ? "少なめ" : "多め"}だった`;
}

function conditionText(name, course, cond, grade, verdict, cell) {
  if (verdict === "even")
    return course === 1
      ? `${name}は${cond.even}、${grade}の平均くらいだった`
      : `${name}は${cond.of}${course}コースで${counted(cell)}`;
  const than = `${name}は${cond.when}、1着が${grade}の平均より`;
  if (verdict === "weak" || verdict === "below") return `${than}少なめだった`;
  return rateOf(cell) < SAY_LINES.often
    ? `${than}多めだった`
    : `${name}は${cond.even}よく勝っている`;
}

// before は2枚目の時の1枚目の向き（逆なら「ただ、」を付ける）
function personLine(c, input, data, lead, before) {
  const boat = c.boats[0];
  const b = input.boats[boat - 1];
  const name = `${MARK[boat]}${b.name}`;
  const cond = condition(c, input, data, lead?.family);
  const use = Boolean(cond);
  const cell = use ? cond.cell : c.cell;
  const p0 = use ? rateOf(data.cells.cells[cond.base]) : c.p0;
  const rate = rateOf(cell);
  const verdict = personVerdict(cell, p0);
  // 走が少なすぎる時は多い・少ないを言わない
  const short = !use && cell[0] < SAY_LINES.cond;
  let text = use
    ? conditionText(name, boat, cond, b.grade, verdict, cell)
    : laneText(name, boat, b.grade, verdict, cell);
  if (short) text = `${name}の${boat}コースは、まだ${cell[0]}走`;
  const but = !short && against(c, cond, rate, p0, before);
  return {
    text: but ? `ただ、${text}` : text,
    cell,
    base: null,
    p0,
    refLabel: `${cond?.ref ?? ""}${b.grade}平均`,
    condition: use ? cond.key : null,
    // 風の本人の値は静的な表の期間。ほかは画面が持っている値の期間
    period: cond?.key === "wind" ? data.cells.meta.terms : null,
    even: verdict === "even",
    scope: "本人",
  };
}

// 1枚目に出した文の、①への向き。本人は出した値（条件つきならその値）で数え、平均くらいの文には向きが無い
function shownLead(lead, line) {
  if (!lead.family.startsWith("person")) return lead;
  const sign = Math.sign(line.rate - line.refRate);
  const toOne = line.even ? 0 : (lead.boats[0] === 1 ? 1 : -1) * sign;
  return { family: lead.family, toOne };
}

const LINE_OF = {
  flying: flyingLine,
  wind: windLine,
  front: frontLine,
  venue: venueLine,
  motor: motorLine,
};

// 母数の呼び方。①②の級の組で数えた値と、外の艇の枠と級で数えた値を分ける。本人の値は級の平均の札が言う
function basisOf(c, input) {
  if (c.family === "person" || c.family === "person1") return null;
  if (c.family !== "motor" || c.boats[0] === 1) return pairBasis(input);
  const boat = c.shown ?? c.boats[0];
  return `${MARK[boat]}が${input.boats[boat - 1].grade}のレース`;
}

// 件数が少ない集計の事実。一言は付けず、値・比べる相手・件数の文だけ
function factOf(c, input, data) {
  const line = LINE_OF[c.family](c, input);
  return {
    family: c.family,
    ...lineName(c, { ...line, cell: c.cell }, input, data.cells.meta),
    rate: rateOf(c.cell),
    refLabel: line.refLabel,
    refRate: line.p0 ?? c.p0,
  };
}

// レース数が少なすぎる会場の値は出さない
const shown = (c) => c.family !== "venue" || c.cell[0] >= SAY_LINES.venueMin;

const isPersonHint = (c) => c.family === "person" || c.family === "person1";

// 候補と一言から、欄の1行にする
function rowOf(c, line, input, data) {
  const cell = line.cell ?? c.cell;
  return {
    family: c.family,
    boats: c.boats ?? [],
    text: line.text,
    ...lineName(c, { ...line, cell }, input, data.cells.meta),
    even: line.even ?? false,
    rate: rateOf(cell),
    n: cell[0],
    wins: cell[1],
    refLabel: line.refLabel,
    refRate: line.p0 ?? c.p0,
    basis: basisOf(c, input),
    condition: line.condition ?? null,
    period: line.period ?? null,
    scope: line.scope,
    shownBoat: line.shownBoat ?? null,
  };
}

/**
 * 欄に出す行（最大3）。input は raceHintPick.js の形に venueName と boats[].name を足した物。
 * 戻り値の rate・n が根拠の値、refRate が比べる相手（棒の縦線）
 */
export function raceHintLines(input, data) {
  const picked = pickRaceHints(input, data).filter(shown);
  const lead = picked[0]?.fallback ? null : picked[0];
  const lines = [];
  for (const [i, c] of picked.entries()) {
    // 「ただ、」は、1枚目に出した文と逆の向きの時だけ
    const before = i === 1 && lead ? shownLead(lead, lines[0]) : null;
    const line = isPersonHint(c)
      ? personLine(c, input, data, i ? lead : null, before)
      : LINE_OF[c.family](c, input);
    lines.push(rowOf(c, line, input, data));
  }
  // 1枚以下のレースは、①が負けた時の勝ち方を足す（ほかの枚は押しのけない）
  const loss = lines.length <= 1 ? lossLine(input, data) : null;
  const all = loss ? [...lines, loss] : lines;
  const extras = thinHints(input, data)
    .filter((c) => shown(c) && !picked.some((p) => p.family === c.family))
    .map((c) => factOf(c, input, data));
  // 1枚目を開いた中に残す
  return extras.length && all.length
    ? [{ ...all[0], extras }, ...all.slice(1)]
    : all;
}
