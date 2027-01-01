/**
 * 龍神ヒント（BOA-1814）の、レースに当てはまる過去の数字の候補と、出す順の選び方。
 * 値は src/data/raceHint/ の静的な集計と、画面がデータ出走表で持っているこのレースの値（級・F・モーター2連率・
 * 前付けの常連・風・本人のコース別の成績）だけで決まる。
 * 差の縮め（m）は並べる順にだけ使い、画面に出すのは生の割合と母数。
 *
 * input = { venue: "06", windSpeed: 6, motorFresh: false,
 *           boats: [{ id: 4544, grade: "A1", flying: false, motor2Rate: 32.1, frontTaker: false,
 *                     course: { n, x, from, to }, fRuns: { n, x } }, …6艇] }
 * course は艇番のコースの公式の期別成績の合算（from・to は合算した期の始めと終わりの日）、fRuns は flyingRuns() の値。
 * 取れない時は null
 */

/** 候補を出す線と並べる線。どれも目安（根拠なし） */
export const PICK_LINES = Object.freeze({
  entry: 0.05,
  line: 0.03,
  motorBand: 10,
  strongWind: 5,
  cards: 3,
  // 集計のレース数がこれ未満の物は、差を言えないので一言にしない（開いた中に件数つきで残す。目安・根拠なし）
  thin: 200,
});

/** 見出し（1枚目）にしない種類。ほかに線を超える物があればそれを先に出す */
const DEMOTE = ["person1", "venue"];

const pairKey = (input) => `${input.boats[0].grade}・${input.boats[1].grade}`;

const cellOf = (data, key) => data.cells.cells[key] ?? [0, 0];
export const rateOf = ([n, x]) => (n ? x / n : null);

const shrunk = (n, x, p0, m) =>
  n && p0 != null && m != null ? (x - n * p0) / (n + m) : 0;

// その日が入る級別の期（5/1〜10/31・11/1〜4/30）の初日。scripts/analysis/race-hint/tables.mjs の平均の数え方と同じ区切り
const termStart = (date) => {
  const [y, m] = date.split("-").map(Number);
  return m >= 5 && m <= 10 ? `${y}-05-01` : `${m >= 11 ? y : y - 1}-11-01`;
};

/**
 * 走を古い順にし、その日の出走の時点の F の本数 held を付ける。出走表の F数（fCount）がある走はその値。
 * 空の走（2026-02-15〜09-20 の大半）は、同じ期の直前の値に、その日以後の前の日までの F の走を足す。
 * 値が無ければ期の初めから数える。走の記録が始まる recordsFrom より前に始まった期は、前の F が分からないので null。
 * その日の F は次の日から数える
 */
function withHeld(records, recordsFrom) {
  let term = null;
  let date = null;
  let count = null;
  let flew = 0;
  return [...records]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => {
      if (termStart(r.date) !== term) {
        [term, date, flew] = [termStart(r.date), r.date, 0];
        count = term >= recordsFrom ? 0 : null;
      } else if (r.date !== date) {
        [date, count, flew] = [r.date, count === null ? null : count + flew, 0];
      }
      if (r.fCount != null) count = r.fCount;
      if (r.isFlying) flew += 1;
      return { ...r, held: count };
    });
}

/**
 * 出走履歴（getRacerScopedRaceStats の行）から、F持ちの時のそのコースの { n, x }。F の本数が分からない走は数えない。
 * 期間は比べる平均と同じ meta の flyingFrom〜to
 */
export function flyingRuns(records, course, { flyingFrom, to }) {
  const runs = withHeld(records, flyingFrom).filter(
    (r) =>
      r.held > 0 &&
      r.actualCourse === course &&
      r.rank1 &&
      r.date >= flyingFrom &&
      r.date <= to,
  );
  return {
    n: runs.length,
    x: runs.filter((r) => r.rank1 === r.boatNumber).length,
  };
}

/** 2連率が「他の5艇の平均」より高い・低い艇の差。欠け・入れ替えの直後は null */
export function motorDiffs(input) {
  const v = input.boats.map((b) => b.motor2Rate);
  const zeros = v.filter((x) => !x).length;
  if (input.motorFresh || v.some((x) => x == null) || zeros > 1) return null;
  const sum = v.reduce((a, x) => a + x, 0);
  return v.map((x) => Math.round((x - (sum - x) / 5) * 1000) / 1000);
}

// 比べた2つのセルから候補を作る。sign は「割合が上がると①に有利なら +1」
function compare(family, cell, base, m, sign, extra = {}) {
  const p0 = rateOf(base);
  if (!cell[0] || p0 == null) return null;
  const score = shrunk(cell[0], cell[1], p0, m);
  const toOne = sign * Math.sign(rateOf(cell) - p0);
  return { family, cell, base, p0, score, toOne, ...extra };
}

// 本人の期の窓が平均の窓とずれる時は、比べない（公式の最新の期の取り込みの前後・出走0の期を飛ばして古い期を
// 足した選手・窓より前のレース）。窓の中の一部だけ（新人）は比べる
const inWindow = (course, terms) =>
  course?.from >= terms.from && course.to === terms.to;

function personCandidates(input, data) {
  return input.boats.map((b, i) => {
    const boat = i + 1;
    if (!inWindow(b.course, data.cells.meta.terms)) return null;
    const base = cellOf(data, `gcourse|${b.grade}|${boat}`);
    const m = data.cells.meta.m[boat === 1 ? "one" : "lane"];
    const family = boat === 1 ? "person1" : "person";
    const cell = [b.course.n, b.course.x];
    return compare(family, cell, base, m, boat === 1 ? 1 : -1, {
      boats: [boat],
    });
  });
}

function flyingCandidates(input, data) {
  const pair = pairKey(input);
  return [1, 2, 3]
    .filter((k) => input.boats[k - 1].flying)
    .map((k) => {
      // 表の値は k より外の艇の勝ち。①の時は①の1着に言い直す
      const own = k === 1;
      const side = ([n, x]) => [n, own ? n - x : x];
      return compare(
        "flying",
        side(cellOf(data, `F|${pair}|${k}|1`)),
        side(cellOf(data, `F|${pair}|${k}|0`)),
        data.cells.meta.m.F,
        own ? 1 : -1,
        { boats: [k] },
      );
    });
}

function motorBoat1(input, data, diff) {
  const { motorBand } = PICK_LINES;
  if (Math.abs(diff) < motorBand) return null;
  const pair = pairKey(input);
  const band = diff > 0 ? "高" : "低";
  return compare(
    "motor",
    cellOf(data, `m1|${pair}|${band}`),
    cellOf(data, `mall|${pair}`),
    data.cells.meta.m.motor1,
    1,
    {
      boats: [1],
      high: diff > 0,
    },
  );
}

// 2〜6号艇のモーターが良い艇は1枚にまとめる（値は差がいちばん大きい艇の枠と級）
function motorOuter(input, data, diffs) {
  const found = [2, 3, 4, 5, 6]
    .filter((no) => diffs[no - 1] >= PICK_LINES.motorBand)
    .map((no) => {
      const g = input.boats[no - 1].grade;
      return compare(
        "motor",
        cellOf(data, `mk|${g}|${no}`),
        cellOf(data, `mkall|${g}|${no}`),
        data.cells.meta.m.motorK,
        -1,
        {
          boats: [no],
          high: true,
        },
      );
    })
    .filter(Boolean)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
  if (!found.length) return null;
  return {
    ...found[0],
    shown: found[0].boats[0],
    boats: found.map((c) => c.boats[0]).sort(),
  };
}

function motorCandidates(input, data) {
  const diffs = motorDiffs(input);
  if (!diffs) return [];
  return [motorBoat1(input, data, diffs[0]), motorOuter(input, data, diffs)];
}

// 前付けの常連。並べる順は全国、見せる値は会場（会場の走が30未満なら全国。30 は number-wording.md の灰の線）
function frontCandidate(input, data) {
  const takers = [2, 3, 4, 5, 6].filter((no) => input.boats[no - 1].frontTaker);
  if (!takers.length) return null;
  const pair = pairKey(input);
  const m = data.cells.meta.m.front;
  const national = compare(
    "front",
    cellOf(data, `front|${pair}|1`),
    cellOf(data, `front|${pair}|0`),
    m,
    1,
  );
  if (!national) return null;
  const local = compare(
    "front",
    cellOf(data, `vfront|${pair}|${input.venue}|1`),
    cellOf(data, `vfront|${pair}|${input.venue}|0`),
    m,
    1,
  );
  const shownCell = local && local.cell[0] >= 30 ? local : null;
  return {
    ...national,
    ...(shownCell && {
      cell: shownCell.cell,
      base: shownCell.base,
      p0: shownCell.p0,
      toOne: shownCell.toOne,
    }),
    local: Boolean(shownCell),
    boats: takers,
  };
}

function venueCandidate(input, data) {
  const pair = pairKey(input);
  return compare(
    "venue",
    cellOf(data, `venue|${pair}|${input.venue}`),
    cellOf(data, `pair|${pair}`),
    data.cells.meta.m.venue,
    1,
  );
}

function windCandidate(input, data) {
  if (!(input.windSpeed >= PICK_LINES.strongWind)) return null;
  const pair = pairKey(input);
  return compare(
    "wind",
    cellOf(data, `vwind|${pair}|${input.venue}|5m以上`),
    cellOf(data, `venue|${pair}|${input.venue}`),
    data.cells.meta.m.wind,
    1,
  );
}

export function raceHintCandidates(input, data) {
  return [
    ...personCandidates(input, data),
    ...flyingCandidates(input, data),
    ...motorCandidates(input, data),
    frontCandidate(input, data),
    venueCandidate(input, data),
    windCandidate(input, data),
  ].filter(Boolean);
}

const bySize = (a, b) => Math.abs(b.score) - Math.abs(a.score);

// 1枚目: 本人の①と会場より、ほかの線を超える物を先にする。そのとき①の本人は2枚目の席
function order(sorted) {
  const top = sorted[0];
  const other = sorted.find(
    (c) => !DEMOTE.includes(c.family) && Math.abs(c.score) >= PICK_LINES.entry,
  );
  const first = other ?? top;
  const rest = sorted.filter((c) => c !== first && c.family !== first.family);
  const one = other && rest.find((c) => c.family === "person1");
  const counter = one ?? rest.find((c) => c.toOne && c.toOne !== first.toOne);
  return { first, counter, rest };
}

const isThin = (c) =>
  !c.family.startsWith("person") && c.cell[0] < PICK_LINES.thin;
const isBig = (c) => Math.abs(c.score) >= PICK_LINES.line;

/** 件数が少ないので一言にしない集計。開いた中に事実として出す */
export const thinHints = (input, data) =>
  raceHintCandidates(input, data).filter((c) => isThin(c) && isBig(c));

/** 出す候補（最大3枚。種類は1つずつ）。目立つ物が無ければ①の本人を fallback の1枚にする */
export function pickRaceHints(input, data, sure = () => true) {
  const all = raceHintCandidates(input, data);
  const big = all.filter((c) => isBig(c) && !isThin(c));
  // 前付けの常連がいるレースの会場の値は、前付けの1枚の中で見る
  const hasFront = big.some((c) => c.family === "front");
  const sorted = big
    .filter((c) => !(hasFront && c.family === "venue"))
    .sort(bySize);
  const one = all.find((c) => c.family === "person1");
  const low = !sorted.length || Math.abs(sorted[0].score) < PICK_LINES.entry;
  // 読めなかった材料がある時は、見出しにする線に届く札が落ちただけかもしれないので、取れた札は消さない
  if (low && !(input.partial && sorted.length)) {
    // ①の本人の値が無く、少ない集計しか残らない時は、会場の①の1着率を出す
    const last =
      one ?? (all.some(isThin) ? all.find((c) => c.family === "venue") : null);
    return last ? [{ ...last, fallback: true }] : [];
  }
  // 風の話が出るレースは、風を問わないいつもの会場の値を出さない
  const windy = sorted.some((c) => c.family === "wind");
  const usable = sorted.filter((c) => !(windy && c.family === "venue"));
  // 欠けで線に届く札が無くなっても、全部読めた時に出る①の本人は残す
  const chosen = fill(order(usable), low && one ? [one] : []);
  if (one && sure(one)) return todayFirst(chosen);
  return todayLead(chosen, usable);
}

// 1枚目と反対の目を置き、残りは種類が重ならない順に枚数まで足す
function fill({ first, counter, rest }, kept) {
  const chosen = [first, ...(counter ? [counter] : [])];
  for (const c of [...rest, ...kept])
    if (
      chosen.length < PICK_LINES.cards &&
      !chosen.some((q) => q.family === c.family)
    )
      chosen.push(c);
  return chosen;
}

// ①の本人が言い切れない時は、今日の話を先頭にし、その次に①の本人
function todayLead(chosen, sorted) {
  const today = sorted.filter(
    (c, i) =>
      TODAY.includes(c.family) &&
      sorted.findIndex((q) => q.family === c.family) === i,
  );
  if (!today.length) return chosen;
  const rest = chosen.filter((c) => !TODAY.includes(c.family));
  rest.sort((a, b) => (b.family === "person1") - (a.family === "person1"));
  return [...today, ...rest].slice(0, PICK_LINES.cards);
}

// 今日だけの話（F持ち・風・前付け）を、いつもの会場の話より先に並べる
export const TODAY = Object.freeze(["flying", "wind", "front"]);
function todayFirst(list) {
  const venue = list.findIndex((c) => c.family === "venue");
  const last = list.findLastIndex((c) => TODAY.includes(c.family));
  if (venue < 0 || last < venue) return list;
  const out = list.filter((_, i) => i !== venue);
  out.splice(last, 0, list[venue]);
  return out;
}
