#!/usr/bin/env node
/**
 * 蒲郡の場の JS（コメント・モーター）と着順の写しから、走ごとの事前の特徴を作る（段4 の効き目の検証）
 *
 * 使い方:
 *   node scripts/analysis/comment-ashi-rank/build-features.js <raw_dir> <results.csv> <ability.csv> <out.csv>
 *   node scripts/analysis/comment-ashi-rank/build-features.js --sample <raw_dir> <n>   （辞書の確かめ用に文を無作為に出す）
 *
 * raw_dir・出力は非公開の置き場（~/.config/ryujin/private/comment-ashi-rank/）に置く。他者の文・選手ごとの向きを repo に入れない。
 * 時点の規則は docs/design/comment-ashi-rank/analysis/gamagori-effect.md の「計画」。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isCancellationConfirmed } from "../../lib/cancellationStatus.js";
import { parseGamagoriCommentJs, parseGamagoriMotorJs, GAMAGORI_STATUSES } from "../../lib/gamagoriCommentParser.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DICT = JSON.parse(fs.readFileSync(path.join(here, "dictionary.json"), "utf8"));
const MARK_POINT = { "◎": 2, "○": 1, "△": 0, "●": -1, "×": -2 };

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SPLIT_RE = new RegExp(DICT.split.map(escapeRe).join("|"));

/** 1つの節の向き（1・−1・0）。語の直後の窓に否定があれば反転、良いと悪いの両方・願望の節は 0 */
function clausePolarity(clause) {
  if (DICT.neutralIfContains.some((x) => clause.includes(x))) return 0;
  const hit = (terms, sign) =>
    terms.flatMap((t) => {
      const i = clause.indexOf(t);
      if (i < 0) return [];
      if (DICT.excludeContexts.some((x) => clause.includes(x) && x.includes(t[0]))) return [];
      const rest = clause.slice(i + t.length, i + t.length + DICT.negationWindow);
      return [DICT.negations.some((n) => rest.includes(n)) ? -sign : sign];
    });
  const signs = new Set([...hit(DICT.positive, 1), ...hit(DICT.negative, -1)]);
  return signs.size === 1 ? [...signs][0] : 0;
}

/** 文の 良い節の数 − 悪い節の数 */
export function textScore(text) {
  return text
    .split(SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean)
    .reduce((sum, c) => sum + clausePolarity(c), 0);
}

const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const ymd = (d) => d.replaceAll("-", "");
const prevDate = (d) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

function readCsv(file) {
  const [head, ...lines] = fs.readFileSync(file, "utf8").trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}

function loadDay(rawDir, kind, date) {
  const f = path.join(rawDir, `07_${kind}_${ymd(date)}.js`);
  if (!fs.existsSync(f)) return null;
  const text = fs.readFileSync(f, "utf8");
  return kind === "comment" ? parseGamagoriCommentJs(text) : parseGamagoriMotorJs(text);
}

const usable = (r) => r && r.status === GAMAGORI_STATUSES.ok;

/** モーター番号 → { markSum, hasMarks, power, isNew } */
function motorIndex(parsed) {
  if (!usable(parsed)) return null;
  return new Map(
    parsed.motors.map((m) => [
      m.motorNumber,
      {
        markSum: m.marks ? Object.values(m.marks).reduce((s, v) => s + (MARK_POINT[v] ?? 0), 0) : null,
        power: m.isNew ? null : m.power,
        isNew: m.isNew,
      },
    ]),
  );
}

/** 節（開催日の連なり）ごとに、その走より前の2連対の数と走数 */
export function seriesForm(rows) {
  const days = [...new Set(rows.map((r) => r.race_date))].sort();
  const seriesOf = new Map();
  let s = 0;
  days.forEach((d, i) => {
    if (i > 0 && prevDate(d) !== days[i - 1]) s += 1;
    seriesOf.set(d, s);
  });
  const sorted = [...rows].sort((a, b) => (a.race_date + a.race_number.padStart(2, "0")).localeCompare(b.race_date + b.race_number.padStart(2, "0")));
  const acc = new Map();
  const out = new Map();
  for (const r of sorted) {
    const key = `${seriesOf.get(r.race_date)}/${r.racer_id}`;
    const a = acc.get(key) ?? { n: 0, top2: 0 };
    out.set(r, { series: seriesOf.get(r.race_date), priorN: a.n, priorTop2: a.top2 });
    if (r.finish) acc.set(key, { n: a.n + 1, top2: a.top2 + (Number(r.finish) <= 2 ? 1 : 0) });
  }
  return out;
}

/** 前日のコメント（D の版の before）の向きの点。D−1 の版の today と同じ文のときだけ使う */
function beforeScoreOf(comment, prevComment, racerId, stats) {
  if (!usable(comment)) return null;
  const b = comment.before.find((c) => c.racerId === racerId);
  const t = usable(prevComment) ? prevComment.today.find((c) => c.racerId === racerId) : null;
  if (!b || !t) return null;
  stats.beforeChecked += 1;
  if (b.text !== t.text) return null;
  stats.beforeMatched += 1;
  return textScore(b.text);
}

/** afterRace ≤ maxAfter の todayNew の向きの点の和（無ければ null） */
function newScoreOf(comment, racerId, maxAfter) {
  if (!usable(comment)) return null;
  const cs = comment.todayNew.filter((c) => c.racerId === racerId && c.afterRace !== null && c.afterRace <= maxAfter);
  return cs.length ? cs.reduce((s, c) => s + textScore(c.text), 0) : null;
}

const blankIfNull = (v) => v ?? "";
const signOrBlank = (v) => (v === null ? "" : sign(v));

function featureLine(r, f, a, motorPrev, motorSame, beforeScore, n1, n2) {
  const both = (n) => (beforeScore === null && n === null ? "" : sign((beforeScore ?? 0) + (n ?? 0)));
  const powerNew = motorPrev ? (motorPrev.isNew ? 1 : 0) : "";
  return [
    r.race_date, r.race_number, r.boat_number, f.series, r.motor_number, r.motor_2rate,
    blankIfNull(a.win_rate), blankIfNull(a.grade), blankIfNull(a.global_2rate),
    f.priorN, f.priorTop2,
    blankIfNull(motorPrev?.markSum), powerNew, blankIfNull(motorPrev?.power),
    blankIfNull(motorSame?.markSum),
    signOrBlank(beforeScore), signOrBlank(n1), both(n1), both(n2),
    r.finish,
  ].join(",");
}

function build(rawDir, resultsCsv, abilityCsv, outCsv) {
  const ability = new Map(readCsv(abilityCsv).map((a) => [`${a.race_date}/${a.race_number}/${a.boat_number}`, a]));
  const rows = readCsv(resultsCsv).filter((r) => r.is_absent !== "true" && !isCancellationConfirmed(r.cancellation_status));
  const form = seriesForm(rows);
  const cache = new Map();
  const day = (kind, d) => {
    const k = `${kind}/${d}`;
    if (!cache.has(k)) cache.set(k, loadDay(rawDir, kind, d));
    return cache.get(k);
  };
  const motorOf = (d, motorNumber) => motorIndex(day("motor", d))?.get(Number(motorNumber)) ?? null;
  const stats = { anomalyDays: new Set(), beforeChecked: 0, beforeMatched: 0 };
  const lines = rows.map((r) => {
    const d = r.race_date;
    const race = Number(r.race_number);
    const comment = day("comment", d);
    if (comment && comment.status === GAMAGORI_STATUSES.unrecognized) stats.anomalyDays.add(d);
    const beforeScore = beforeScoreOf(comment, day("comment", prevDate(d)), r.racer_id, stats);
    const a = ability.get(`${d}/${r.race_number}/${r.boat_number}`) ?? {};
    return featureLine(
      r, form.get(r), a, motorOf(prevDate(d), r.motor_number), motorOf(d, r.motor_number),
      beforeScore, newScoreOf(comment, r.racer_id, race - 1), newScoreOf(comment, r.racer_id, race - 2),
    );
  });
  const head = "race_date,race_number,boat_number,series,motor_number,motor_2rate,win_rate,grade,global_2rate,prior_n,prior_top2,mark_sum_prev,power_new_prev,power_prev,mark_sum_same,before_pol,new_pol,comment_pol,comment_pol_r2,finish";
  fs.writeFileSync(outCsv, `${head}\n${lines.join("\n")}\n`);
  console.log(JSON.stringify({ rows: lines.length, anomalyDays: [...stats.anomalyDays].length, beforeChecked: stats.beforeChecked, beforeMatched: stats.beforeMatched }));
}

function sample(rawDir, n) {
  const texts = fs.readdirSync(rawDir)
    .filter((f) => /^07_comment_\d{8}\.js$/.test(f))
    .flatMap((f) => {
      const r = parseGamagoriCommentJs(fs.readFileSync(path.join(rawDir, f), "utf8"));
      return usable(r) ? [...r.before, ...r.todayNew].map((c) => c.text) : [];
    });
  let seed = 20261209;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i += 1) {
    const t = texts[Math.floor(rnd() * texts.length)];
    console.log(`${i}\t${sign(textScore(t))}\t${t}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  if (args[0] === "--sample") sample(args[1], Number(args[2]));
  else build(...args);
}
