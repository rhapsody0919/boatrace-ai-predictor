#!/usr/bin/env node
/**
 * オーナー本人の言葉（手で打った文・作業中に送った文・質問カードの答え）を、手元の会話記録から期間で全部抜き出す（週1回の知見の集約の入力）。
 * 行の判定は scripts/lib/ownerApprovalFind.js。1件を探して画面に出すのは owner-approval.js、期間の全件をファイルに出すのがこれ（記録は数GB）。
 *
 * 使い方: node scripts/maintenance/owner-utterances.js --since 2026-12-18 --out ~/.config/ryujin/private/knowledge/owner-2026-12-25.md
 * - 言葉は非公開。~/.config/ryujin/private/ の下にだけ書き、画面には件数だけを出す
 * - 手で打った文が0件なら成功にせず落ちる（記録の形が変わった疑い。漏れを「無し」と読ませない）
 */
import { createReadStream, existsSync, mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { rowOf } from "../lib/ownerApprovalFind.js";

const MARKS = ['"kind":"human"', '"answers":'].map((m) => Buffer.from(m));

/** 印を含む行だけを取り出す。行に分けず、印の位置から前後の改行を探す（同じ行は1回） */
export function linesWith(buf, marks = MARKS) {
  const starts = new Map();
  for (const mark of marks) {
    for (let i = buf.indexOf(mark); i !== -1; ) {
      const start = buf.lastIndexOf(10, i) + 1;
      const end = buf.indexOf(10, i);
      const stop = end === -1 ? buf.length : end;
      starts.set(start, stop);
      i = buf.indexOf(mark, stop);
    }
  }
  return [...starts].sort((a, b) => a[0] - b[0]).map(([start, stop]) => buf.toString("utf8", start, stop));
}

/** 会話記録1本（Buffer の塊の列）の、本人の言葉の行と、読めなかった行の数 */
export async function readRows(chunks) {
  const rows = [];
  let malformed = 0;
  const take = (buf) => {
    for (const line of linesWith(buf)) {
      try {
        const row = rowOf(JSON.parse(line));
        if (row && !row.sidechain) rows.push(row);
      } catch {
        malformed += 1;
      }
    }
  };
  let rest = [];
  for await (const chunk of chunks) {
    const cut = chunk.lastIndexOf(10) + 1;
    if (cut === 0) {
      rest.push(chunk); // 1行がまだ終わらない
      continue;
    }
    take(Buffer.concat([...rest, chunk.subarray(0, cut)]));
    rest = [chunk.subarray(cut)];
  }
  take(Buffer.concat(rest));
  return { rows, malformed };
}

/** since（YYYY-MM-DD、JST）以降を時刻の順に。同じ時刻・同じ言葉（会話の分岐の写し）は1回 */
export function selectRows(rows, since) {
  const from = Date.parse(`${since}T00:00:00+09:00`);
  const byKey = new Map(rows.filter((r) => Date.parse(r.timestamp) >= from).map((r) => [`${r.timestamp}|${JSON.stringify(r.qa)}`, r]));
  return [...byKey.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/** symlink と大文字小文字の違いを解いた実際の場所。まだ無い部分はそのまま足す */
const realOf = (p, disk) => (disk.exists(p) ? disk.real(p) : path.join(realOf(path.dirname(p), disk), path.basename(p)));
const DISK = { exists: existsSync, real: realpathSync.native };

/** 許した置き場（root）の下か */
export const isUnder = (out, root, disk = DISK) => {
  const rel = path.relative(realOf(path.resolve(root), disk), realOf(path.resolve(out), disk));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
};

const textOf = (r) => r.qa.map((x) => (x.question ? `問: ${x.question}\n答: ${x.answer}` : x.answer)).join("\n");

async function main(argv) {
  const opt = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : "");
  const [since, out] = [opt("--since"), opt("--out")];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !out) throw new Error("--since YYYY-MM-DD と --out <パス> が要る");
  const root = path.join(os.homedir(), ".config/ryujin/private");
  if (!isUnder(out, root)) throw new Error(`本人の言葉は非公開なので ${root} の下にだけ書く（受け取った値: ${out}）`);
  const base = path.join(os.homedir(), ".claude/projects");
  const fromMs = Date.parse(`${since}T00:00:00+09:00`);
  const files = readdirSync(base)
    .filter((d) => d.includes("boatrace-ai-predictor"))
    .flatMap((d) => readdirSync(path.join(base, d)).filter((f) => f.endsWith(".jsonl")).map((f) => path.join(base, d, f)))
    .filter((f) => statSync(f).mtimeMs >= fromMs);
  const read = [];
  for (const f of files) read.push(await readRows(createReadStream(f, { highWaterMark: 4 << 20 })));
  const all = read.flatMap((r) => r.rows);
  const rows = selectRows(all, since);
  const count = (kind) => rows.filter((r) => r.kind === kind).length;
  if (!count("typed")) throw new Error(`${files.length} 本の記録から手で打った文が0件。記録の形が変わった疑い`);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, rows.map((r) => `## ${r.timestamp} ${String(r.sessionId).slice(0, 8)}\n${textOf(r)}`).join("\n\n") + "\n", { mode: 0o600 });
  const noTime = all.filter((r) => !r.timestamp).length;
  console.log(`${files.length} 本の記録: 手で打った文 ${count("typed")}・カードの答え ${count("card")}（読めない行 ${read.reduce((n, r) => n + r.malformed, 0)}・時刻の無い行 ${noTime}）`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`owner-utterances: ${e.message}`);
    process.exit(1);
  });
}
