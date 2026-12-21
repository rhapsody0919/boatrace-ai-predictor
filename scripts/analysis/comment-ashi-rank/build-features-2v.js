#!/usr/bin/env node
/**
 * 徳山・三国の出走表のページと着順の写しから、走ごとの事前の特徴を作る（段4 の再現の検証）
 *
 * 使い方:
 *   node scripts/analysis/comment-ashi-rank/build-features-2v.js <raw_dir> <results.csv> <out.csv>
 *   node scripts/analysis/comment-ashi-rank/build-features-2v.js --prejoin <raw_dir> <days.csv> <out.json>   （着順を読まない集計）
 *   node scripts/analysis/comment-ashi-rank/build-features-2v.js --sample <raw_dir> <venue> <n>             （辞書の確かめ用の文）
 *
 * raw_dir は `{場}_{YYYYMMDD}_{RR}.html`（非公開の置き場）。時点の規則は docs/design/comment-ashi-rank/analysis/tokuyama-mikuni-effect.md。
 * 他者の文・選手ごとの値を repo に入れない。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isCancellationConfirmed } from "../../lib/cancellationStatus.js";
import { VENUE_YOSOU_STATUSES, parseMikuniGroupSyussou, parseTokuyamaSyussou } from "../../lib/venueYosouPageParser.js";
import { seriesForm, textScore } from "./build-features.js";

const PARSE = { 18: parseTokuyamaSyussou, 10: parseMikuniGroupSyussou };
const POINT = { "◎": 2, "○": 1, "△": 0 };
const ymd = (d) => d.replaceAll("-", "");
export const prevDate = (d) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};
const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const blank = (v) => (v === null || v === undefined ? "" : v);

function readCsv(file) {
  const [head, ...lines] = fs.readFileSync(file, "utf8").trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}

/** その場・その日の12R のページを読み、登番 → その日の値（どのレースのページでも同じはずなので最初の物） */
export function makeDayReader(rawDir) {
  const cache = new Map();
  const stats = { pages: 0, unrecognized: 0, empty: 0, conflicts: 0 };
  return {
    stats,
    day(venue, date) {
      const key = `${venue}/${date}`;
      if (cache.has(key)) return cache.get(key);
      const byRacer = new Map();
      let any = false;
      for (let r = 1; r <= 12; r += 1) {
        const f = path.join(rawDir, `${venue}_${ymd(date)}_${String(r).padStart(2, "0")}.html`);
        if (!fs.existsSync(f)) continue;
        stats.pages += 1;
        const p = PARSE[venue](fs.readFileSync(f, "utf8"));
        if (p.status === VENUE_YOSOU_STATUSES.unrecognized) stats.unrecognized += 1;
        if (p.status !== VENUE_YOSOU_STATUSES.ok) {
          stats.empty += 1;
          continue;
        }
        any = true;
        for (const b of p.boats) {
          byRacer.set(`${b.racerId}/${r}`, b); // 評価はレースごと
          const prev = byRacer.get(b.racerId);
          if (prev && prev.comment !== b.comment) stats.conflicts += 1;
          if (!prev) byRacer.set(b.racerId, b);
        }
      }
      const v = any ? byRacer : null;
      cache.set(key, v);
      return v;
    },
  };
}

const markSum = (b) => {
  if (!b?.marks) return null;
  const vs = [b.marks.start, b.marks.stretch, b.marks.turn];
  return vs.every((m) => m in POINT) ? vs.reduce((s, m) => s + POINT[m], 0) : null;
};

/** 三国: D の版の履歴のうち日付が D−1 以前の最も新しい文 */
export function mikuniPriorComment(b, date) {
  const prior = (b?.history ?? []).filter((h) => h.date < date).sort((x, y) => y.date.localeCompare(x.date));
  return prior[0]?.text ?? null;
}

const polOf = (text) => (text === null ? null : sign(textScore(text)));

/** 徳山: D−1 の版の印とコメント（D の版の印は報告だけ） */
function tokuyamaFeatures(reader, date, racerId) {
  const prev = reader.day("18", prevDate(date))?.get(racerId) ?? null;
  const same = reader.day("18", date)?.get(racerId) ?? null;
  return { markPrev: markSum(prev), markSame: markSum(same), evaluation: null, pol: polOf(prev?.comment || null) };
}

/** 三国: D−1 以前の履歴の文と、D の版のそのレースの評価（空欄は "-"） */
function mikuniFeatures(reader, date, racerId, race) {
  const day = reader.day("10", date);
  const inRace = day?.get(`${racerId}/${Number(race)}`) ?? null;
  const evaluation = inRace ? (inRace.evaluation ?? "-") : null;
  return { markPrev: null, markSame: null, evaluation, pol: polOf(mikuniPriorComment(day?.get(racerId) ?? null, date)) };
}

/** 1走の事前の特徴 */
const featuresOf = (reader, venue, date, racerId, race) =>
  venue === "18" ? tokuyamaFeatures(reader, date, racerId) : mikuniFeatures(reader, date, racerId, race);

/** 三国: D の版の履歴の D−1 の文と、D−1 の版の表の文の一致 */
function mikuniConsistency(reader, dates) {
  let checked = 0;
  let matched = 0;
  for (const d of dates) {
    const today = reader.day("10", d);
    const yesterday = reader.day("10", prevDate(d));
    if (!today || !yesterday) continue;
    for (const [id, b] of today) {
      if (id.includes("/")) continue;
      const h = b.history.find((x) => x.date === prevDate(d));
      const y = yesterday.get(id);
      if (!h || !y) continue;
      checked += 1;
      if (h.text === y.comment) matched += 1;
    }
  }
  return { checked, matched };
}

function build(rawDir, resultsCsv, outCsv) {
  const reader = makeDayReader(rawDir);
  const all = readCsv(resultsCsv).filter(
    (r) => ["10", "18"].includes(String(Number(r.venue_code))) && r.is_absent !== "true" && !isCancellationConfirmed(r.cancellation_status),
  );
  const lines = [];
  for (const venue of ["18", "10"]) {
    const rows = all.filter((r) => String(Number(r.venue_code)) === venue);
    const form = seriesForm(rows);
    for (const r of rows) {
      const f = form.get(r);
      const x = featuresOf(reader, venue, r.race_date, r.racer_id, r.race_number);
      lines.push(
        [
          venue, r.race_date, r.race_number, r.boat_number, f.series, r.motor_number, r.motor_2rate,
          r.win_rate, r.grade, r.global_2rate, blank(r.exhibition_time), f.priorN, f.priorTop2,
          blank(x.markPrev), blank(x.markSame), blank(x.evaluation), blank(x.pol), r.finish,
        ].join(","),
      );
    }
  }
  const head = "venue,race_date,race_number,boat_number,series,motor_number,motor_2rate,win_rate,grade,global_2rate,exhibition_time,prior_n,prior_top2,mark_sum_prev,mark_sum_same,evaluation,comment_pol,finish";
  fs.writeFileSync(outCsv, `${head}\n${lines.join("\n")}\n`);
  console.log(JSON.stringify({ rows: lines.length, ...reader.stats }));
}

/** 着順を読まない集計: 日・走の数、値の付いた割合、分布、三国の時点の一致 */
function prejoin(rawDir, daysCsv, outJson) {
  const reader = makeDayReader(rawDir);
  const days = readCsv(daysCsv);
  const out = {};
  for (const venue of ["18", "10"]) {
    const dates = days.filter((x) => String(Number(x.venue_code)) === venue).map((x) => x.race_date).filter((d) => reader.day(venue, d));
    const starts = dates.flatMap((d) =>
      [...reader.day(venue, d).keys()].filter((k) => k.includes("/")).map((k) => {
        const [id, race] = k.split("/");
        return featuresOf(reader, venue, d, id, race);
      }),
    );
    const dist = (key) => starts.reduce((m, s) => ((m[String(s[key])] = (m[String(s[key])] ?? 0) + 1), m), {});
    out[venue] = {
      days: dates.length,
      starts: starts.length,
      mark_sum_prev: dist("markPrev"),
      evaluation: dist("evaluation"),
      comment_pol: dist("pol"),
      ...(venue === "10" ? { history_vs_prev_page: mikuniConsistency(reader, dates) } : {}),
    };
  }
  out.reader = reader.stats;
  fs.writeFileSync(outJson, `${JSON.stringify(out, null, 1)}\n`);
  console.log(JSON.stringify(out));
}

function sample(rawDir, venue, n) {
  const files = fs.readdirSync(rawDir).filter((f) => f.startsWith(`${venue}_`) && f.endsWith(".html")).sort();
  const texts = [...new Set(files.flatMap((f) => {
    const p = PARSE[venue](fs.readFileSync(path.join(rawDir, f), "utf8"));
    return p.status === VENUE_YOSOU_STATUSES.ok ? p.boats.map((b) => b.comment).filter(Boolean) : [];
  }))];
  let seed = 20261209;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i += 1) {
    const t = texts[Math.floor(rnd() * texts.length)];
    console.log(`${i}\t${sign(textScore(t))}\t${t}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "--prejoin") prejoin(...rest);
  else if (mode === "--sample") sample(rest[0], rest[1], Number(rest[2]));
  else build(mode, ...rest);
}
