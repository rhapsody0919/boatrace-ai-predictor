#!/usr/bin/env node
/**
 * 徳山・三国の選手コメントを、着順を含まない LLM の入力（レースごと）に書き出す（コメント順位（AI）の評価）
 *
 * 使い方: node scripts/analysis/comment-ashi-rank/build-llm-input.js <raw_dir> <results.csv> <out_dir>
 *   out_dir/input.jsonl   … 1行1レース { key, items: [{ label, text }] }（LLM に渡す物。艇番・選手・場・日付を含まない）
 *   out_dir/labels.jsonl  … 1行1レース { key, venue, date, race, map: { label: boat } }（結合に使う。LLM に渡さない）
 * 文の時点は段4と同じ（徳山は D−1 の版、三国は D の版の履歴の D−1 以前の最も新しい文）。
 * 計画: docs/design/comment-ashi-rank/analysis/llm-rank-effect.md。他者の文は out_dir（非公開の置き場）だけに書き、repo に入れない。
 */
import fs from "node:fs";
import path from "node:path";
import { isCancellationConfirmed } from "../../lib/cancellationStatus.js";
import { makeDayReader, mikuniPriorComment, prevDate } from "./build-features-2v.js";

const LABELS = ["A", "B", "C", "D", "E", "F"];

function readCsv(file) {
  const [head, ...lines] = fs.readFileSync(file, "utf8").trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}

/** レースの鍵から決まる乱数（記号の振り方と並びを毎回同じにする。salt を変えると別の振り方） */
function shuffled(key, salt, xs) {
  let seed = [...`${key}/${salt}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function commentOf(reader, venue, date, racerId) {
  if (venue === "18") return reader.day("18", prevDate(date))?.get(racerId)?.comment || null;
  return mikuniPriorComment(reader.day("10", date)?.get(racerId) ?? null, date);
}

export function buildRaces(reader, rows, salt) {
  const byRace = new Map();
  for (const r of rows) {
    const venue = String(Number(r.venue_code));
    const key = `${venue}_${r.race_date}_${r.race_number}`;
    if (!byRace.has(key)) byRace.set(key, { key, venue, date: r.race_date, race: Number(r.race_number), boats: [] });
    const text = commentOf(reader, venue, r.race_date, r.racer_id);
    if (text) byRace.get(key).boats.push({ boat: Number(r.boat_number), text });
  }
  return [...byRace.values()]
    .filter((x) => x.boats.length >= 2)
    .map((x) => {
      const order = shuffled(x.key, salt, x.boats);
      const labels = shuffled(x.key, `${salt}/label`, LABELS).slice(0, order.length);
      return {
        input: { key: x.key, items: order.map((b, i) => ({ label: labels[i], text: b.text })) },
        label: { key: x.key, venue: x.venue, date: x.date, race: x.race, n: order.length, map: Object.fromEntries(order.map((b, i) => [labels[i], b.boat])) },
      };
    });
}

function main(rawDir, resultsCsv, outDir, salt = "run1") {
  const rows = readCsv(resultsCsv).filter(
    (r) => ["10", "18"].includes(String(Number(r.venue_code))) && r.is_absent !== "true" && !isCancellationConfirmed(r.cancellation_status),
  );
  const races = buildRaces(makeDayReader(rawDir), rows, salt);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `input-${salt}.jsonl`), races.map((x) => JSON.stringify(x.input)).join("\n") + "\n");
  fs.writeFileSync(path.join(outDir, `labels-${salt}.jsonl`), races.map((x) => JSON.stringify(x.label)).join("\n") + "\n");
  const count = (v, full) => races.filter((x) => x.label.venue === v && (full ? x.label.n === 6 : true)).length;
  console.log(JSON.stringify({ races: races.length, tokuyama: count("18"), tokuyama6: count("18", true), mikuni: count("10"), mikuni6: count("10", true) }));
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main(...process.argv.slice(2));
