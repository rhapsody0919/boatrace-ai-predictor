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
  // 「よく勝っている」「勝ちやすい」と書く割合の下限（半分に届かない割合を勝つと読ませない）
  often: 0.5,
  lost: 0.6,
  lostVenue: 0.5,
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

// 集計の比べの言い方は過去形（「増えた」は昔より増えたと読めるので使わない）
const past = (verdict) =>
  verdict === "up" || verdict === "more" ? "多かった" : "少なかった";

// 「勝ちやすい」「負けやすい」は、差を言えて 5ポイント以上の時だけ（目安・根拠なし）
const clearly = (verdict, cell, base) =>
  (verdict === "up" || verdict === "down") &&
  Math.abs(gap(rateOf(cell), rateOf(base))) >= SAY_LINES.clear;

// 「勝ちやすい」は半分を超える時だけ（半分に届かない割合を勝つと読ませない）。「負けやすい」は、下がっても
// 6割ある割合には書かない（lost の線。会場と全国の比べは lostVenue）。どちらも目安（根拠なし）
const easy = ({ cell, base }, lost = SAY_LINES.lost) => {
  const verdict = cellVerdict(cell, base);
  if (!clearly(verdict, cell, base)) return null;
  if (verdict === "down") return rateOf(cell) < lost ? "①が負けやすい" : null;
  return rateOf(cell) > SAY_LINES.often ? "①が勝ちやすい" : null;
};

function flyingLine(c) {
  const v = cellVerdict(c.cell, c.base);
  const k = MARK[c.boats[0]];
  let text = `全国では、${k}がF持ちだと外の艇の1着が${past(v)}`;
  if (v === "flat")
    text = `全国では、${k}がF持ちでも外の艇の1着はほぼ同じだった`;
  if (
    v === "up" &&
    clearly(v, c.cell, c.base) &&
    rateOf(c.cell) > SAY_LINES.often
  )
    text = `${k}がF持ちだと、外の艇が勝ちやすい`;
  return { text, refLabel: "Fなし", scope: "全国" };
}

// ①の1着の割合を、条件のある時とない時で比べる一言
function conditionOne(c, sure, plain) {
  const v = cellVerdict(c.cell, c.base);
  if (v === "flat") return `${plain}でも、①の1着はほぼ同じだった`;
  const word = easy(c);
  return word ? `${sure}は、${word}` : `${plain}と、①の1着は${past(v)}`;
}

function windLine(c, input) {
  const v = cellVerdict(c.cell, c.base);
  const name = input.venueName;
  let text = conditionOne(c, `風が強い${name}`, `${name}は風が5m以上だ`);
  if (v === "flat") text = `${name}は風が5m以上でも、①の1着はほぼ同じだった`;
  return { text, refLabel: "全部の風", scope: name };
}

function frontLine(c, input) {
  const v = cellVerdict(c.cell, c.base);
  if (c.local) {
    const name = input.venueName;
    let text = conditionOne(c, `イン屋がいる${name}`, `${name}でイン屋がいる`);
    if (v === "flat") text = `${name}はイン屋がいても、①の1着はほぼ同じだった`;
    return { text, refLabel: "いない時", scope: name };
  }
  let text = `全国では、イン屋がいると${easy(c) ?? `①の1着は${past(v)}`}`;
  if (v === "flat") text = "全国では、イン屋がいても①の1着はほぼ同じだった";
  return { text, refLabel: "いない時", scope: "全国" };
}

function venueLine(c, input) {
  const v = cellVerdict(c.cell, c.base);
  const name = input.venueName;
  const short =
    v === "down" && clearly(v, c.cell, c.base)
      ? "①が全国ほど勝てていない"
      : null;
  const word = easy(c, SAY_LINES.lostVenue) ?? short;
  let text = word
    ? `${name}は、${word}`
    : `${name}の①は、全国より1着が${past(v)}`;
  if (v === "flat") text = `${name}の①の1着は、全国並みだった`;
  return { text, refLabel: "全国", scope: name };
}

function motorText(c, v) {
  const head = `モーター2連率が${c.high ? "高い" : "低い"}${MARK[c.shown ?? c.boats[0]]}`;
  return v === "flat"
    ? `${head}も、1着はほぼ同じだった`
    : `${head}は、1着が${past(v)}`;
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

// 本人の今日の条件。F持ちの時（走が足りる時）、次に風5m以上
function condition(c, input, data, lead) {
  const boat = c.boats[0];
  const b = input.boats[boat - 1];
  if (b.flying && lead !== "wind" && b.fRuns?.n >= SAY_LINES.cond)
    return {
      key: "flying",
      cell: [b.fRuns.n, b.fRuns.x],
      base: `gcourseF|${b.grade}|${boat}`,
      at: "F持ちの時",
      even: "F持ちでも",
      ref: "F持ちの",
    };
  const wind = windRuns(data, b.id, boat);
  if (input.windSpeed >= PICK_LINES.strongWind && wind)
    return {
      key: "wind",
      cell: wind,
      base: `gcourseW|${b.grade}|${boat}`,
      at: "強い風の時",
      even: "強い風でも",
      ref: "強い風の",
    };
  return null;
}

// 「でも」は、1枚目と①への向きが逆で、差が5ポイント以上の時だけ。条件つきの1枚目には同じ条件で数えた値に限る
// 前付けの1枚目の後ろには、同じ条件の本人の値が無いので「でも」を付けない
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

// 本人の一言。線に届かない段は、級の平均より多め・少なめと言う
function laneText(name, course, grade, verdict, rate) {
  if (verdict === "strong") return `${name}は${course}コースが得意`;
  if (verdict === "weak") return `${name}は${course}コースで苦戦`;
  const head = `${name}の${course}コースは、`;
  if (verdict === "even") return `${head}${grade}の平均くらい`;
  const vs = `${name}の${course}コースの1着は、${grade}の平均より`;
  if (verdict === "below") return `${vs}少なめ`;
  return rate >= SAY_LINES.often
    ? `${name}は${course}コースでよく勝っている`
    : `${vs}多め`;
}

function conditionText(name, cond, grade, verdict, rate, but) {
  if (verdict === "even")
    return `${name}は、${cond.at}も、${grade}の平均くらい`;
  const head = `${name}の${cond.at}の1着は、${grade}の平均より`;
  if (verdict === "weak" || verdict === "below") return `${head}少なめ`;
  if (rate < SAY_LINES.often) return `${head}多め`;
  return but
    ? `${name}は、${cond.even}勝っている`
    : `${name}は${cond.even}よく勝っている`;
}

function personLine(c, input, data, lead) {
  const boat = c.boats[0];
  const b = input.boats[boat - 1];
  const name = `${MARK[boat]}${b.name}`;
  const cond = condition(c, input, data, lead?.family);
  const use = Boolean(cond);
  const cell = use ? cond.cell : c.cell;
  const p0 = use ? rateOf(data.cells.cells[cond.base]) : c.p0;
  const rate = rateOf(cell);
  const verdict = personVerdict(cell, p0);
  const but = against(c, cond, rate, p0, lead);
  let text = use
    ? conditionText(name, cond, b.grade, verdict, rate, but)
    : laneText(name, boat, b.grade, verdict, rate);
  // 走が少なすぎる時は多い・少ないを言わない
  if (!use && cell[0] < SAY_LINES.cond)
    text = `${name}の${boat}コースは、まだ${cell[0]}走`;
  return {
    text: but && (use || cell[0] >= SAY_LINES.cond) ? `でも${text}` : text,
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

/**
 * 欄に出す行（最大3）。input は raceHintPick.js の形に venueName と boats[].name を足した物。
 * 戻り値の rate・n が根拠の値、refRate が比べる相手（棒の縦線）
 */
export function raceHintLines(input, data) {
  const picked = pickRaceHints(input, data);
  const lead = picked[0]?.fallback ? null : picked[0];
  const lines = picked.map((c, i) => {
    const isPerson = c.family === "person" || c.family === "person1";
    const line = isPerson
      ? personLine(c, input, data, i ? lead : null)
      : LINE_OF[c.family](c, input);
    const cell = line.cell ?? c.cell;
    const named = { ...line, cell };
    return {
      family: c.family,
      boats: c.boats ?? [],
      text: line.text,
      ...lineName(c, named, input, data.cells.meta),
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
  });
  // 1枚以下のレースは、①が負けた時の勝ち方を足す（ほかの枚は押しのけない）
  const loss = lines.length <= 1 ? lossLine(input, data) : null;
  const all = loss ? [...lines, loss] : lines;
  const extras = thinHints(input, data)
    .filter((c) => !picked.some((p) => p.family === c.family))
    .map((c) => factOf(c, input, data));
  // 1枚目を開いた中に残す
  return extras.length && all.length
    ? [{ ...all[0], extras }, ...all.slice(1)]
    : all;
}
