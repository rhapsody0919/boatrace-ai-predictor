/**
 * 龍神ヒント（BOA-1814）の一言。候補（raceHintPick.js）を、ファンの言葉の1文と根拠の値にする。
 * 「〜やすい」「得意」「苦戦」は差を言える所まで来た時だけ（docs/knowledge/number-wording.md の「言える」）。
 * 来ていなければ過去の記録の事実の文にする。原因・今日の結果・買い目は書かない。
 */
import {
  PICK_LINES,
  TODAY,
  pickRaceHints,
  rateOf,
  thinHints,
} from "./raceHintPick.js";
import { lineName } from "./raceHintNames.js";
import { lossLine, pairBasis } from "./raceHintLoss.js";

/**
 * 言い切る線。z は比べた本数が多いので 3（1.96 より高くする）、レース数 200、差3ポイントはどれも目安（根拠なし）。
 * 選手は走が少ないので 30走（number-wording.md の灰の線）と 5ポイント・z 3（目安）。
 * cond は本人の多い・少ないを言う走数の下限（目安）。本人の一言と値は、並べる順を決めるのに使った全部の走の成績で、
 * F持ち・風5m以上の時の本人の成績は conds に事実で持つ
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
// 条件のある時とない時の比べ（F持ち・風・前付け・モーター）の言い方
const change = (verdict) =>
  verdict === "up" || verdict === "more" ? "増えていた" : "減っていた";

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

// 全国の集計の行は、文の頭で全国の値だと分かるようにする。①がF持ちの値は①の1着、②③は外の誰かの1着
function flyingLine(c) {
  const v = cellVerdict(c.cell, c.base);
  const k = c.boats[0];
  const head = `全国では、${MARK[k]}がF持ち`;
  const who = k === 1 ? "①の1着" : `${MARK[k + 1]}〜⑥の誰かが勝つ`;
  const same = k === 1 ? "は" : "割合は";
  const changed = k === 1 ? "が" : "事が";
  const text =
    v === "flat"
      ? `${head}でも、${who}${same}ほぼ同じだった`
      : `${head}だと${k === 1 ? "" : "、"}${who}${changed}${change(v)}`;
  const refLabel = k === 1 ? "Fなし" : `${MARK[k]}がFなし`;
  return { text, refLabel, scope: "全国" };
}

// ①の1着の割合を、条件のある時とない時で比べる一言。where は「風5m以上の浜名湖では、」のような文の前半
function conditionOne(c, where) {
  const v = cellVerdict(c.cell, c.base);
  if (v === "flat") return `${where}①の1着はほぼ同じだった`;
  return `${where}${easy(c) ?? `①の1着が${change(v)}`}`;
}

function windLine(c, input) {
  const name = input.venueName;
  const text = conditionOne(c, `風5m以上の${name}では、`);
  return { text, refLabel: "風を問わず", scope: name };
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
  const [one, two] = input.boats;
  const refLabel = `全国の①${one.grade}・②${two.grade}`;
  return { text: venueText(c, name), refLabel, scope: name };
}

function motorText(c, v) {
  const head = `全国では、モーター2連率が${c.high ? "高い" : "低い"}${MARK[c.shown ?? c.boats[0]]}`;
  return v === "flat"
    ? `${head}の1着は、ほぼ同じだった`
    : `${head}は1着が${change(v)}`;
}

// 値は全国の、c.shown の艇の枠（高い艇がいくつあっても1艇の枠と級）
function motorLine(c) {
  const v = cellVerdict(c.cell, c.base);
  return {
    text: motorText(c, v),
    refLabel: "モーターを問わず",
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

// 今日の条件（F持ち・風5m以上）の時の本人の成績。一言と値には使わず、開いた中に事実で並べる
function conditions(c, input, data) {
  const boat = c.boats[0];
  const b = input.boats[boat - 1];
  const found = [];
  if (b.flying && b.fRuns?.n)
    found.push({ key: "flying", n: b.fRuns.n, x: b.fRuns.x });
  const wind = windRuns(data, b.id, boat);
  if (input.windSpeed >= PICK_LINES.strongWind && wind)
    found.push({ key: "wind", n: wind[0], x: wind[1] });
  return found;
}

// 2枚目の頭の「ただ、」は、1枚目と①への向きが逆で、差が5ポイント以上の時だけ。
// 本人の値は全部の走の値なので、条件つきの1枚目（F持ち・風・前付け）とモーターの後ろには付けない
const NO_BUT_AFTER = ["motor", "flying", "wind", "front"];
function against(c, rate, p0, lead) {
  if (
    !lead ||
    NO_BUT_AFTER.includes(lead.family) ||
    Math.abs(gap(rate, p0)) < SAY_LINES.personDiff
  )
    return false;
  const toOne = (c.boats[0] === 1 ? 1 : -1) * Math.sign(rate - p0);
  return Boolean(lead.toOne) && toOne !== lead.toOne;
}

// 本人の一言。「得意」は半分以上の時だけ。級の平均との高低は、差を言える段だけ「高い」、ほかは過去の事実で
// 「高かった・低かった」。30走未満は「2倍以上・半分以下」も言わない（平均が5%未満のコースは10走1勝でも2倍になる）
// 「平均くらい」は1コースだけで言い、2〜6コースは言い切らずに走数と勝った数を書く
const counted = ([n, x]) => `${n}走${x}勝`;

function laneText(name, course, grade, verdict, cell, p0) {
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
  const than = `${name}の${course}コース1着率は、${grade}平均`;
  const up = verdict !== "below";
  const tense = verdict === "strong" ? "" : "だった";
  const far = up ? gap(rate, 2 * p0) >= 0 : gap(rate, p0 / 2) <= 0;
  if (far && cell[0] >= SAY_LINES.runs)
    return `${than}の${up ? "2倍以上" : "半分以下"}${tense}`;
  if (verdict === "strong") return `${than}より高い`;
  return `${than}より${up ? "高かった" : "低かった"}`;
}

// before は2枚目の時の1枚目の向き（逆なら「ただ、」を付ける）
function personLine(c, input, data, before) {
  const boat = c.boats[0];
  const b = input.boats[boat - 1];
  const name = `${MARK[boat]}${b.name}`;
  const { cell, p0 } = c;
  const rate = rateOf(cell);
  const verdict = personVerdict(cell, p0);
  // 走が少なすぎる時は多い・少ないを言わない
  const short = cell[0] < SAY_LINES.cond;
  const text = short
    ? `${name}の${boat}コースは、まだ${cell[0]}走`
    : laneText(name, boat, b.grade, verdict, cell, p0);
  const but = !short && against(c, rate, p0, before);
  return {
    text: but ? `ただ、${text}` : text,
    cell,
    base: null,
    p0,
    refLabel: `${b.grade}平均`,
    conds: conditions(c, input, data),
    even: verdict === "even",
    scope: "本人",
  };
}

// 1枚目に出した文の、①への向き。本人は出した値で数え、平均くらいの文には向きが無い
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
    scope: line.scope,
    shownBoat: line.shownBoat ?? null,
  };
}

// ①の本人が「得意」「苦戦」まで言える時
const sureOne = ({ cell, p0 }) => {
  const verdict = personVerdict(cell, p0);
  return (
    verdict === "weak" ||
    (verdict === "strong" && rateOf(cell) >= SAY_LINES.often)
  );
};

// 「①が勝つ」向きの行: ①の本人か会場の値が、比べる相手より高い
const forOne = (c, line) => Boolean(c) && gap(rateOf(c.cell), c.p0) >= line;

// 「①が負けた時は」は3枚目の候補。①の本人と会場の「①が勝つ話」が2枚並ぶ時は、会場の行より先にする
function withLoss(picked, loss) {
  if (!loss) return picked;
  const one = picked.find((c) => c.family === "person1");
  const venue = picked.find((c) => c.family === "venue");
  if (forOne(one, SAY_LINES.personDiff) && forOne(venue, SAY_LINES.diff)) {
    const out = picked.filter((c) => c !== venue);
    out.splice(out.indexOf(one) + 1, 0, loss);
    return out.length < PICK_LINES.cards ? [...out, venue] : out;
  }
  return picked.length < PICK_LINES.cards ? [...picked, loss] : picked;
}

// ①の本人が「平均くらい」の時は先頭に置かない: 今日の話の後ろは「①が負けた時は」、相手の本人、①の本人の順
function evenLast(slots) {
  const one = slots.find((c) => c.family === "person1");
  if (!one || personVerdict(one.cell, one.p0) !== "even") return slots;
  const opponents = [
    ...slots.filter((c) => c.family === "loss"),
    ...slots.filter((c) => c.family === "person"),
  ];
  if (!opponents.length) return slots;
  const today = slots.filter((c) => TODAY.includes(c.family));
  const placed = [...today, ...opponents, one];
  return [...placed, ...slots.filter((c) => !placed.includes(c))];
}

/**
 * 欄に出す行（最大3）。input は raceHintPick.js の形に venueName と boats[].name を足した物。
 * 戻り値の rate・n が根拠の値、refRate が比べる相手（棒の縦線）
 */
export function raceHintLines(input, data) {
  const picked = pickRaceHints(input, data, sureOne).filter(shown);
  const slots = evenLast(withLoss(picked, lossLine(input, data)));
  const [head] = slots;
  const lead = head?.fallback || head?.family === "loss" ? null : head;
  const lines = [];
  for (const [i, c] of slots.entries()) {
    if (c.family === "loss") {
      lines.push(c);
      continue;
    }
    // 「ただ、」は、1枚目に出した文と逆の向きの時だけ
    const before = i === 1 && lead ? shownLead(lead, lines[0]) : null;
    const line = isPersonHint(c)
      ? personLine(c, input, data, before)
      : LINE_OF[c.family](c, input);
    lines.push(rowOf(c, line, input, data));
  }
  const extras = thinHints(input, data)
    .filter((c) => shown(c) && !picked.some((p) => p.family === c.family))
    .map((c) => factOf(c, input, data));
  // 1枚目を開いた中に残す
  return extras.length && lines.length
    ? [{ ...lines[0], extras }, ...lines.slice(1)]
    : lines;
}
