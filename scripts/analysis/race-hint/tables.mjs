// 龍神ヒントの集計。古い順にレースを進め、その日より前の走だけで決まる状態（F持ち・前付けの常連）を付けながら数える
import {
  MAIN_FROM,
  day,
  isFull,
  motorDiff,
  motorSwaps,
  windBand,
  windDir,
} from "./rows.mjs";

export const WINDOW_DAYS = 730;
/** 2連率が他の5艇の平均と10ポイント以上違えば「高」「低」（目安・根拠なし） */
const MOTOR_BAND = 10;

/** 級別の期（5/1〜10/31・11/1〜4/30） */
const term = (d) => {
  const [y, m] = d.split("-").map(Number);
  return m >= 5 && m <= 10 ? `${y}-1` : `${m >= 11 ? y : y - 1}-2`;
};

const bump = (T, key, hit) => {
  const c = (T[key] ??= [0, 0]);
  c[0]++;
  if (hit) c[1]++;
};

const person = (people, id) => {
  let p = people.get(id);
  if (!p)
    people.set(id, (p = { g: "", runs: [], outer: [], head: 0, took: 0 }));
  return p;
};

// 本人の値は、結果のあるレースの、進入コースが分かる全走（6艇そろわないレースも含む）
function addRun(p, r, b) {
  p.runs.push({
    date: r.date,
    c: b.c,
    win: b.k === 1,
    w: (r.ws ?? 0) >= 5,
  });
  if (b.no < 2) return;
  p.outer.push([day(r.date), b.c < b.no]);
  if (b.c < b.no) p.took++;
}

// その日の走は、次の日から本人の値と F に入る
function remember(state, r) {
  const decided = r.b.some((x) => x.k === 1);
  for (const b of r.b) {
    const p = person(state.people, b.r);
    p.g = b.g || p.g;
    if (b.c && decided) addRun(p, r, b);
    if (b.f) state.held.add(`${b.r}|${term(r.date)}`);
  }
}

// 前付けの常連（このレースの日より前の730日で、2〜6号艇の走が20以上・前付けが3割以上。画面の札と同じ）。
// 日は進むだけなので、窓から出た走は先頭から外していく
function isInya(p, today) {
  while (
    p.head < p.outer.length &&
    p.outer[p.head][0] < day(today) - WINDOW_DAYS
  )
    if (p.outer[p.head++][1]) p.took--;
  const n = p.outer.length - p.head;
  return n >= 20 && p.took / n >= 0.3;
}

/**
 * 級×コースの1着（本人の値と比べる相手）。全部と風5m以上は本人と同じ直近3期、F持ちの時は画面の本人の
 * 出走履歴に F数がある本体の表の期間
 */
function countCourse(T, r, terms) {
  const recent = r.date >= terms.from && r.date <= terms.to;
  for (const b of r.b) {
    if (!b.c) continue;
    const win = b.k === 1;
    if (recent) bump(T, `gcourse|${b.g}|${b.c}`, win);
    if (recent && (r.ws ?? 0) >= 5) bump(T, `gcourseW|${b.g}|${b.c}`, win);
    if (b.held && r.date >= MAIN_FROM) bump(T, `gcourseF|${b.g}|${b.c}`, win);
  }
}

/** ①②の級の組ごとの、会場・風・F持ち・前付けの有無の数 */
function countRace(T, r, pair, front) {
  const one = r.b[0].k === 1;
  const winner = r.b.find((b) => b.k === 1).no;
  const band = windBand(r.ws);
  const dir = windDir(r);
  bump(T, `pair|${pair}`, one);
  bump(T, `venue|${pair}|${r.v}`, one);
  bump(T, `front|${pair}|${front}`, one);
  bump(T, `vfront|${pair}|${r.v}|${front}`, one);
  // ①が1着でないレースの、勝った艇番と決まり手
  if (!one)
    for (const at of [r.v, "全国"])
      bump(T, `loss|${at}|${pair}|${winner}|${r.kim}`, true);
  if (band) {
    bump(T, `wind|${pair}|${band}`, one);
    bump(T, `vwind|${pair}|${r.v}|${band}`, one);
  }
  if (dir) {
    bump(T, `dir|${pair}|${dir}`, one);
    bump(T, `vdir|${pair}|${r.v}|${dir}`, one);
  }
  for (let k = 1; k <= 3; k++)
    bump(T, `F|${pair}|${k}|${r.b[k - 1].held ? 1 : 0}`, winner > k);
}

function countMotor(T, r, pair, diff) {
  const band =
    diff[0] <= -MOTOR_BAND ? "低" : diff[0] >= MOTOR_BAND ? "高" : "並";
  bump(T, `mall|${pair}`, r.b[0].k === 1);
  bump(T, `m1|${pair}|${band}`, r.b[0].k === 1);
  for (const b of r.b.slice(1)) {
    bump(T, `mkall|${b.g}|${b.no}`, b.k === 1);
    if (diff[b.no - 1] >= MOTOR_BAND) bump(T, `mk|${b.g}|${b.no}`, b.k === 1);
  }
}

function countFullRace(state, r, swaps) {
  const pair = `${r.b[0].g}・${r.b[1].g}`;
  const front = r.b.some(
    (b) => b.no >= 2 && isInya(person(state.people, b.r), r.date),
  );
  countRace(state.T, r, pair, front ? 1 : 0);
  const diff = motorDiff(r, swaps);
  if (diff) countMotor(state.T, r, pair, diff);
}

/** races は古い順。terms は直近3期の { from, to } */
export function walk(races, terms) {
  const swaps = motorSwaps(races);
  const state = { T: {}, people: new Map(), held: new Set() };
  let cur = "";
  let pending = [];
  const flush = () => {
    for (const r of pending) remember(state, r);
    pending = [];
  };
  for (const r of races) {
    if (r.date !== cur) {
      flush();
      cur = r.date;
    }
    for (const b of r.b) b.held = state.held.has(`${b.r}|${term(r.date)}`);
    pending.push(r);
    if (r.b.some((b) => b.k === 1)) countCourse(state.T, r, terms);
    if (isFull(r)) countFullRace(state, r, swaps);
  }
  flush();
  return state;
}
