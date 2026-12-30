#!/usr/bin/env node
/**
 * by-flying.sql と同じ数え方を、公式の成績の書き出し（月ごとの JSON。手元にだけ置く）から数えて
 * data/analysis/theory-cards/flying.json を作る。DB には接続しない。
 *
 *   node scripts/analysis/theory-cards/flying-from-export.mjs <書き出しの置き場> [--sql-check]
 *
 * 置き場の形: base/{k,r}-YYYY-MM.json（`race_id|艇番:登番:級:コース:着,…|…`）と
 * {sk,sr}-YYYY-MM.json（`race_id|艇番:ST:FかLの印,…|…`）。k は 2025-12-02 まで（F は負の ST）、r はその後（F は印と正の ST）
 * --sql-check は同じ行を PGlite の run_facts に入れて by-flying.sql を回し、件数が一致するかを照らす
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const FROM = "2019-05-01";
const TO = "2026-12-26";
const [dir, flag] = process.argv.slice(2);
assert.ok(dir, "書き出しの置き場を渡す");

const rowsOf = (sub, re) =>
  readdirSync(sub)
    .filter((f) => re.test(f))
    .sort()
    .flatMap((f) => {
      const t = JSON.parse(readFileSync(`${sub}/${f}`, "utf8")).rows[0]?.t;
      return t ? t.split(";").map((line) => ({ era: f.startsWith("sk") ? "k" : "r", line })) : [];
    });

const flying = new Set();
for (const { era, line } of rowsOf(dir, /^s[kr]-\d{4}-\d{2}\.json$/)) {
  const [id, boats] = line.split("|");
  for (const b of boats.split(",")) {
    const [no, st, mark] = b.split(":");
    const v = st === "" ? null : Number(st);
    if (mark === "1" && v !== null && (era === "k" ? v < 0 : v >= 0 && v < 0.5)) flying.add(`${id}:${no}`);
  }
}

const races = rowsOf(`${dir}/base`, /^[kr]-\d{4}-\d{2}\.json$/)
  .map(({ line }) => {
    const [id, boats] = line.split("|");
    return {
      id,
      date: id.slice(0, 10),
      boats: boats.split(",").map((x) => {
        const [no, racer, , course, rank] = x.split(":");
        return { no: Number(no), racer, course: Number(course) || null, rank: Number(rank) || null, f: flying.has(`${id}:${no}`) };
      }),
    };
  })
  .filter((r) => r.date >= FROM && r.date <= TO)
  .sort((a, b) => a.id.localeCompare(b.id));

const termOf = (date) => {
  const [y, m] = date.split("-").map(Number);
  return m >= 5 && m <= 10 ? `${y}-1` : `${m >= 11 ? y : y - 1}-2`;
};
const isFull = (r) =>
  r.boats.length === 6 &&
  new Set(r.boats.map((b) => b.course).filter(Boolean)).size === 6 &&
  r.boats.filter((b) => b.rank === 1).length === 1;

const cells = new Map(); // "艇番:F持ちか" → [レース数, 外の艇の1着]
const freq = { races: 0, any: 0, two: 0 };
const held = new Map(); // "登番:期" → 前の日までの F の数
let day = null;
let today = [];
for (const r of races) {
  if (r.date !== day) {
    for (const key of today) held.set(key, (held.get(key) ?? 0) + 1);
    today = [];
    day = r.date;
  }
  const term = termOf(r.date);
  const holds = r.boats.map((b) => (held.get(`${b.racer}:${term}`) ?? 0) > 0);
  for (const b of r.boats) if (b.f) today.push(`${b.racer}:${term}`);
  if (!isFull(r)) continue;
  const winner = r.boats.find((b) => b.rank === 1).no;
  const inner = r.boats.filter((b, i) => b.no <= 3 && holds[i]).length;
  freq.races += 1;
  if (inner >= 1) freq.any += 1;
  if (inner >= 2) freq.two += 1;
  r.boats.forEach((b, i) => {
    if (b.no > 3) return;
    const key = `${b.no}:${holds[i]}`;
    const [n, win] = cells.get(key) ?? [0, 0];
    cells.set(key, [n + 1, win + (winner > b.no ? 1 : 0)]);
  });
}
const rows = [1, 2, 3].flatMap((boat) => [false, true].map((h) => [boat, h, ...cells.get(`${boat}:${h}`)]));

if (flag === "--sql-check") {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(
    "create table run_facts (race_id text, race_date date, racer_id text, boat_number int, course int, finish_rank int, is_flying bool)",
  );
  const all = races.flatMap((r) => r.boats.map((b) => [r.id, r.date, b.racer, b.no, b.course ?? "", b.rank ?? "", b.f].join(",")));
  await db.query("copy run_facts from '/dev/blob' with (format csv)", [], { blob: new Blob([all.join("\n")]) });
  const sql = readFileSync(new URL("./by-flying.sql", import.meta.url), "utf8");
  const res = await db.query(sql);
  assert.deepEqual(res.rows.map((x) => [x.boat, x.holds, Number(x.n), Number(x.outer_win)]), rows);
  console.log("by-flying.sql（PGlite）と件数が一致");
}

const out = {
  measuredAt: "2026-12-29",
  scripts: "scripts/analysis/theory-cards/by-flying.sql（同じ数え方を flying-from-export.mjs が書き出しから数えた）",
  period: `${FROM}〜${TO}`,
  note: "F 持ちは級別の期の中で前の日までに F がある艇。母数は6艇の進入がそろい1着が1艇のレース。全24場。条件はそろえていない素の件数",
  fields: ["boat", "holdsF", "n", "outerWin"],
  rows,
  racesWithFlyingInBoats1to3: freq,
};
writeFileSync("data/analysis/theory-cards/flying.json", `${JSON.stringify(out)}\n`);
for (const [boat, h, n, win] of rows) console.log(boat, h, n, win, ((100 * win) / n).toFixed(1));
console.log(freq, ((100 * freq.any) / freq.races).toFixed(1), ((100 * freq.two) / freq.races).toFixed(1));
