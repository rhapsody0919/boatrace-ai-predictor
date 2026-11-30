#!/usr/bin/env node
/**
 * generate-inventory-index.js — 棚卸し・台帳の索引 docs/reference/inventory-index.md を作る。
 *
 *   node scripts/maintenance/generate-inventory-index.js            # 作って書く
 *   node scripts/maintenance/generate-inventory-index.js --dry-run  # 作るだけで書かない（件数を出す）
 *
 * 入力は docs/ の md に置いた印だけ。印は文書の頭（最初の見出しの直後か前）か
 * 節の頭（見出しの直後）に1行で置く:
 *   <!-- inventory: what=何を数えたか; key=行のキー; as-of=YYYY-MM-DD -->
 * 同じ棚卸しを知らずに作り直すのを防ぐため（2026-11-30 に2回。system-architect の審査で
 * 索引は手で書かず生成物にした）。生成物は PR に含めず、master へのマージ後に
 * regenerate-generated-docs.yml が作り直す（generated-docs.js の GENERATED_DOCS、ADR-0078）。
 * 印の形と付け忘れは verify-inventory-index.js が見る（判定の本体 checkRepo はここに置く。新しい verify は
 * child_process・fs を持てないため）。付け忘れの罠は、ファイル名か見出しが棚卸し・台帳に当たるのに印が無い物を
 * 赤にする。今ある分は TRAP_BASELINE_FILE に固定した（減る向きだけ。足さない）。
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

export const INDEX_FILE = "docs/reference/inventory-index.md";
export const TRAP_BASELINE_FILE = "scripts/maintenance/inventory-trap-baseline.json";
const DOCS_DIR = "docs";
const NAME_TRAP = /(inventory|ledger|catalog|棚卸|台帳)/i;
const HEADING_TRAP = /(棚卸|台帳)/;
const MARKER_LINE = /^<!--\s*inventory:(.*?)-->$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE = /^(```|~~~)/;
const REQUIRED = ["what", "key", "as-of"];

/** YYYY-MM-DD で、実在する日か */
function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 印の中身 "what=…; key=…; as-of=…" を読む。誤りは errors に文で返す */
export function parseMarkerBody(body) {
  const fields = {};
  const errors = [];
  for (const part of body.split(";").map((p) => p.trim()).filter(Boolean)) {
    const eq = part.indexOf("=");
    if (eq < 0) {
      errors.push(`「${part}」に = が無い`);
      continue;
    }
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (!REQUIRED.includes(k)) errors.push(`知らない項目「${k}」（使えるのは ${REQUIRED.join("・")}）`);
    else if (k in fields) errors.push(`「${k}」が2回ある`);
    else fields[k] = v;
  }
  for (const k of REQUIRED) {
    if (!fields[k]) errors.push(`「${k}」が欠けている`);
  }
  if (fields["as-of"] && !isValidDate(fields["as-of"])) {
    errors.push(`as-of「${fields["as-of"]}」が YYYY-MM-DD の実在する日でない`);
  }
  return { fields, errors };
}

/**
 * 1つの md の印を集める。section は節の見出し（文書の頭の印なら null）。
 * @returns {{ markers: Array<{file:string,line:number,section:string|null,what:string,key:string,asOf:string}>, errors: string[] }}
 */
export function extractMarkers(file, text) {
  const lines = text.split("\n");
  const markers = [];
  const errors = [];
  let inFence = false;
  let headingsSeen = 0;
  let currentHeading = null; // 直前の見出しの文
  let prevNonBlank = null; // "heading" | "other" | null（ファイルの頭）
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (FENCE.test(line)) {
      inFence = !inFence;
      prevNonBlank = "other";
      return;
    }
    if (inFence || line === "") return;
    const h = HEADING.exec(line);
    if (h) {
      headingsSeen += 1;
      currentHeading = h[2];
      prevNonBlank = "heading";
      return;
    }
    const m = MARKER_LINE.exec(line);
    if (m) {
      const where = `${file}:${i + 1}`;
      if (prevNonBlank === "other") {
        errors.push(`${where}: 印は文書の頭か節の頭（見出しの直後）に置く`);
      }
      const { fields, errors: fe } = parseMarkerBody(m[1]);
      for (const e of fe) errors.push(`${where}: ${e}`);
      if (fe.length === 0) {
        markers.push({
          file,
          line: i + 1,
          // 最初の見出しの直後か、見出しより前なら文書の頭
          section: headingsSeen <= 1 ? null : currentHeading,
          what: fields.what,
          key: fields.key,
          asOf: fields["as-of"],
        });
      }
      return; // 印の続く行も「頭」のうちに数える
    }
    if (/^<!--\s*inventory:/.test(line)) {
      errors.push(`${file}:${i + 1}: 印は1行に <!-- inventory: … --> だけを書く`);
    }
    prevNonBlank = "other";
  });
  return { markers, errors };
}

const cell = (s) => String(s).replace(/\|/g, "\\|");

/** 索引の md を組み立てる（ファイル名・行の順に並べる） */
export function renderIndex(markers) {
  const sorted = [...markers].sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
  );
  const head = [
    "# 棚卸し・台帳の索引",
    "",
    "> 機械生成（`scripts/maintenance/generate-inventory-index.js`）。手で直さない。PR に含めず、master へのマージの後に CI が作り直す（ADR-0078）。",
    ">",
    "> 載せ方: 文書の頭か節の頭に `<!-- inventory: what=何を数えたか; key=行のキー; as-of=YYYY-MM-DD -->` を1行置く。新しい棚卸しを始める前にここを引く。",
    "",
    `${sorted.length}件。`,
    "",
    "| ファイル | 節 | 何を数えたか | 行のキー | 時点 |",
    "|---|---|---|---|---|",
  ];
  const rows = sorted.map(
    (m) =>
      `| [${cell(m.file)}](../../${m.file}) | ${m.section ? cell(m.section) : "（文書の全体）"} | ${cell(m.what)} | ${cell(m.key)} | ${m.asOf} |`,
  );
  return `${[...head, ...rows].join("\n")}\n`;
}

/** docs/ の下の md を名前の順に（生成物の索引自身を除く）。git を呼ばず fs で辿る */
export function listDocsMarkdown(root = ROOT) {
  return readdirSync(path.join(root, DOCS_DIR), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith(".md"))
    .map((d) => path.relative(root, path.join(d.parentPath, d.name)).split(path.sep).join("/"))
    .filter((f) => f !== INDEX_FILE)
    .sort();
}

/**
 * 1つの md の付け忘れ（理由の文の配列）。名が罠に当たり印が1つも無い・罠に当たる見出しの節に印が無い（文書の頭の印は全ての節を覆う）。
 * excused はその md の今ある分（baseline の値。null は表に無い）
 */
export function trapProblems(file, text, excused = null) {
  const { markers } = extractMarkers(file, text);
  const out = [];
  const nameHit = NAME_TRAP.test(path.posix.basename(file));
  if (nameHit && markers.length === 0 && excused === null) {
    out.push(`${file}: ファイル名が棚卸し・台帳に当たるのに印が無い`);
  }
  if (markers.some((m) => m.section === null)) return out;
  let inFence = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (FENCE.test(line)) inFence = !inFence;
    const h = !inFence && HEADING.exec(line);
    if (!h || !HEADING_TRAP.test(h[2])) continue;
    if (markers.some((m) => m.section === h[2])) continue;
    if (excused?.includes(h[2])) continue;
    out.push(`${file}: 見出し「${h[2]}」が棚卸し・台帳に当たるのに、その節にも文書の頭にも印が無い`);
  }
  return out;
}

export function collect(root = ROOT) {
  const markers = [];
  const errors = [];
  for (const file of listDocsMarkdown(root)) {
    const r = extractMarkers(file, readFileSync(path.join(root, file), "utf8"));
    markers.push(...r.markers);
    errors.push(...r.errors);
  }
  return { markers, errors };
}

/** 印の誤りと付け忘れを全部の md で見る（verify が呼ぶ） */
export function checkRepo(root = ROOT) {
  const baseline = JSON.parse(readFileSync(path.join(root, TRAP_BASELINE_FILE), "utf8"));
  const { markers, errors } = collect(root);
  const traps = listDocsMarkdown(root).flatMap((file) =>
    trapProblems(file, readFileSync(path.join(root, file), "utf8"), baseline[file] ?? null),
  );
  return { markers, errors, traps };
}

function main() {
  const { markers, errors } = collect();
  // 壊れた印を黙って落とした索引で上書きしない
  if (errors.length > 0) {
    throw new Error(`印の誤り ${errors.length}件:\n  ${errors.join("\n  ")}`);
  }
  console.log(JSON.stringify({ markers: markers.length }));
  if (process.argv.includes("--dry-run")) return;
  writeFileSync(path.join(ROOT, INDEX_FILE), renderIndex(markers));
  console.error(`generate-inventory-index: ${INDEX_FILE} に書いた`);
}

const invokedDirectly =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (invokedDirectly) {
  try {
    main();
  } catch (e) {
    console.error(`generate-inventory-index: ${e.message}`);
    process.exit(1);
  }
}
