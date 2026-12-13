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
import crypto from "node:crypto";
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

/** レースの鍵から決まる並べ替え（毎回同じ。salt を変えると独立の振り方。種は sha256、31倍の和は salt の1字違いで相関した） */
export function shuffled(key, salt, xs) {
  const h = crypto.createHash("sha256").update(`${key}/${salt}`).digest();
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = h.readUInt32BE((i % 8) * 4) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 再現性の関門のレース: 場ごとに6艇そろいのうち sha256(key) の小さい順に n 件（着順を見ない無作為） */
export function gateKeys(labels, n) {
  const hash = (k) => crypto.createHash("sha256").update(`gate/${k}`).digest("hex");
  return ["18", "10"].flatMap((v) => labels.filter((x) => x.venue === v && x.n === 6).map((x) => x.key).sort((a, b) => hash(a).localeCompare(hash(b))).slice(0, n));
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
  fs.writeFileSync(path.join(outDir, "gate-keys.txt"), gateKeys(races.map((x) => x.label), 200).join("\n") + "\n");
  const count = (v, full) => races.filter((x) => x.label.venue === v && (full ? x.label.n === 6 : true)).length;
  console.log(JSON.stringify({ races: races.length, tokuyama: count("18"), tokuyama6: count("18", true), mikuni: count("10"), mikuni6: count("10", true) }));
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main(...process.argv.slice(2));
