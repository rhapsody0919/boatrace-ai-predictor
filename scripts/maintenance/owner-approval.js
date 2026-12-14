#!/usr/bin/env node
/**
 * 質問カード（AskUserQuestion）へのオーナーの答えを、会話記録（~/.claude/projects/*\/*.jsonl）から探して原文を出す（読むだけ）。
 * 窓口が「オーナーは本当にそう答えたか」を一次情報で確かめるための道具。承認かどうかの判定はしない（人が原文を読む）。
 * OWNER_APPROVED・SKILL.md の承認の定義は変えない（オーナー 2026-12-14「両方進めて」、窓口の会話）。
 * 使い方: node scripts/maintenance/owner-approval.js find [--pr N] [--session ID] [--since YYYY-MM-DD] [--dir 会話記録の根]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { filterRows, formatRow, parseApprovalRows } from "../lib/ownerApprovalFind.js";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!["--pr", "--session", "--since", "--dir"].includes(k) || v === undefined) {
      throw new Error(`知らない引数か値が無い: ${k}`);
    }
    out[k.slice(2)] = v;
  }
  return out;
}

function listJsonl(root, sinceMs) {
  const files = [];
  for (const d of readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of readdirSync(path.join(root, d.name))) {
      if (!f.endsWith(".jsonl")) continue;
      const p = path.join(root, d.name, f);
      if (sinceMs !== null && statSync(p).mtimeMs < sinceMs) continue; // 更新が since より前の記録に since 以降の行は無い
      files.push(p);
    }
  }
  return files;
}

export function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd !== "find") throw new Error("使い方: owner-approval.js find [--pr N] [--session ID] [--since YYYY-MM-DD] [--dir 根]");
  const a = parseArgs(rest);
  const cond = { pr: a.pr, session: a.session, since: a.since };
  filterRows([], cond); // 条件の検査だけ先に行う
  const sinceMs = a.since ? Date.parse(a.since) : null;
  const root = a.dir ?? path.join(homedir(), ".claude", "projects");
  const found = [];
  let malformed = 0;
  for (const p of listJsonl(root, sinceMs)) {
    const parsed = parseApprovalRows(readFileSync(p, "utf8"));
    malformed += parsed.malformed;
    found.push(...filterRows(parsed.rows, cond));
  }
  found.sort((x, y) => String(x.timestamp).localeCompare(String(y.timestamp)));
  const lines = found.length ? found.map(formatRow) : ["見つからない（カードの答えは無い。口頭の承認は会話の text 行を別に探す）"];
  if (malformed) lines.push(`注意: 読めない行が ${malformed} 行あった`);
  return lines.join("\n\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    console.log(main(process.argv.slice(2)));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}
