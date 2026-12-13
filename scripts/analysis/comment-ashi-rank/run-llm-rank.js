#!/usr/bin/env node
/**
 * build-llm-input.js の入力をレースごとに `claude -p` へ渡し、コメント順位（AI）を書き出す（再開できる）
 *
 * 使い方: node scripts/analysis/comment-ashi-rank/run-llm-rank.js <input.jsonl> <out.jsonl> [--model claude-haiku-5-5] [--limit N] [--keys keys.txt] [--parallel 4]
 * 出力は1行1レース { key, order: ["C","A",…] | null, error, attempt, input_tokens, model, prompt_sha, cli, sec }。既に out で順位の付いた key は飛ばす（失敗の行は次の実行で回し直し、読む側は key ごとに最後の行を使う）。
 * 道具・設定・MCP・スラッシュコマンドを切り、空のディレクトリで動かす。CLAUDE.md が混ざらないかは input_tokens で確かめる。着順は入力に無い。
 * 計画: docs/design/comment-ashi-rank/analysis/llm-rank-effect.md
 */
import { execFile, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROMPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "llm-rank-prompt.md");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};

/** 出力の順位が入力の記号のちょうど並べ替えか */
export function validOrder(order, labels) {
  return Array.isArray(order) && order.length === labels.length && [...order].sort().join() === [...labels].sort().join();
}

function schemaOf(labels) {
  return JSON.stringify({
    type: "object",
    properties: { order: { type: "array", items: { type: "string", enum: labels }, minItems: labels.length, maxItems: labels.length } },
    required: ["order"],
  });
}

// アプリの中の会話から受け継いだ CLAUDE_CODE_* 等があると CLI が別の認証を探して失敗する（2026-12-13）。最小の環境で動かす
const CLEAN_ENV = { HOME: process.env.HOME, PATH: process.env.PATH, USER: process.env.USER };

function callClaude(race, model, cwd) {
  const labels = race.items.map((x) => x.label);
  const user = race.items.map((x) => `${x.label}: ${x.text}`).join("\n");
  const args = ["-p", user, "--model", model, "--system-prompt-file", PROMPT, "--tools", "", "--setting-sources", "", "--strict-mcp-config",
    "--disable-slash-commands", "--no-session-persistence", "--output-format", "json", "--json-schema", schemaOf(labels)];
  return new Promise((resolve) => {
    execFile("claude", args, { cwd, env: CLEAN_ENV, timeout: 120000, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      // 失敗の理由は stdout の JSON の result か stderr にある（コマンドの文はコメントを含むので残さない）
      const tail = (t) => String(t ?? "").slice(-300);
      try {
        const j = JSON.parse(stdout);
        if (j.is_error) return resolve({ order: null, error: `cli: ${tail(j.result)}` });
        const order = j.structured_output?.order ?? JSON.parse(j.result).order;
        const inputTokens = (j.usage?.input_tokens ?? 0) + (j.usage?.cache_read_input_tokens ?? 0) + (j.usage?.cache_creation_input_tokens ?? 0);
        return resolve(validOrder(order, labels) ? { order, error: null, input_tokens: inputTokens } : { order: null, error: "invalid order" });
      } catch (e) {
        return resolve({ order: null, error: err ? `exec: ${err.code ?? ""} ${tail(stderr)}` : `parse: ${tail(e.message)}` });
      }
    });
  });
}

async function main() {
  const [inFile, outFile] = process.argv.slice(2);
  const model = arg("--model", "claude-haiku-5-5");
  const limit = Number(arg("--limit", "Infinity"));
  const parallel = Number(arg("--parallel", "4"));
  const keysFile = arg("--keys", null);
  const want = keysFile ? new Set(fs.readFileSync(keysFile, "utf8").trim().split("\n")) : null;
  const promptSha = crypto.createHash("sha256").update(fs.readFileSync(PROMPT)).digest("hex").slice(0, 12);
  const done = new Set(fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.order).map((x) => x.key) : []);
  const todo = fs.readFileSync(inFile, "utf8").trim().split("\n").map((l) => JSON.parse(l))
    .filter((r) => !done.has(r.key) && (!want || want.has(r.key))).slice(0, limit);
  const cli = execFileSync("claude", ["--version"], { encoding: "utf8", env: CLEAN_ENV }).trim();
  const tries = new Map();
  for (const l of fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8").trim().split("\n").filter(Boolean) : []) tries.set(JSON.parse(l).key, JSON.parse(l).attempt ?? 1);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "llm-rank-"));
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const race = todo[next++];
      const t0 = Date.now();
      const res = await callClaude(race, model, cwd); // 失敗は次の実行で回し直す。試した回数を attempt に残す
      const attempt = (tries.get(race.key) ?? 0) + 1;
      fs.appendFileSync(outFile, `${JSON.stringify({ key: race.key, ...res, attempt, model, prompt_sha: promptSha, cli, sec: (Date.now() - t0) / 1000 })}\n`);
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  console.log(JSON.stringify({ ran: todo.length, model, promptSha }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
