#!/usr/bin/env node
/**
 * 窓口（オーナーと対話するセッション）が PR を見回り、入れる道具。判定は windowPrRules.js（純粋な関数）。
 *   node scripts/maintenance/window-pr.js sweep          開いている claude/・codex/ の PR を振り分けて1行ずつ出す（読むだけ）
 *   node scripts/maintenance/window-pr.js land <番号>... CI を待ち、条件を満たした PR だけ名義の App で入れる
 * land は番号を名指しした PR だけを入れる（まとめて全部は入れない）。オーナーが会話で直接承認した PR は
 * OWNER_APPROVED=1 でファン評価の条件を飛ばし、guard-weakening の赤も通す（守る場所の条件・ほかの check の赤は飛ばさない）。
 * WINDOW_GUARD_PASS=1 は窓口の判断（オーナー 2026-12-18 の委任）で、guard-weakening の赤だけを通す。job の注記を読み、
 * 許す型（試験名が消えた・spec を消した・expect が減った・verify の決まりの変更）だけのときに限る。読めなければ止める
 * （ファン評価・.claude/ の承認・ほかの check の赤は飛ばさない。docs/operation/guard-weakening-unrequire-owner-steps.md）。
 * 止め置きは MERGE_HOLDS（既定 ~/.config/ryujin/private/merge-holds.txt。1行「番号 理由」）。
 * 前は窓口の scratchpad の wait-merge.sh・sweep.sh（セッションと共に消えた）。2026-11-30 のハーネスの点検の1。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  classify,
  codeownerPatterns,
  failureMessages,
  inFreeze,
  migrationClashes,
  ownerNote,
} from "./windowPrRules.js";
import { landE2eBlock } from "./windowPrLandE2e.js";
import { guardIo } from "../lib/e2eSelectionGate.js";
import { GATE_CONFIG_PATH } from "./e2e-scope.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HOLDS =
  process.env.MERGE_HOLDS ??
  join(homedir(), ".config/ryujin/private/merge-holds.txt");
const LABEL = {
  hold: "止め置き",
  pending: "待ち（CI 中）",
  nochecks: "check 無し",
  red: "赤",
  conflict: "衝突",
  notclean: "まだ入れられない",
  owner: "オーナー（守る場所）",
  nofan: "ファン評価なし（画面）",
  ok: "入れてよい",
};

const run = (cmd, args) =>
  execFileSync(cmd, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
const gh = (...args) => run("gh", args);
const sleep = (sec) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, sec * 1000);
const hhmm = () => {
  const d = new Date();
  return d.getHours() * 100 + d.getMinutes();
};
const clock = () => new Date().toTimeString().slice(0, 5);

function holds() {
  if (!existsSync(HOLDS)) return new Map();
  return new Map(
    readFileSync(HOLDS, "utf8")
      .split("\n")
      .map((l) => l.trim().match(/^(\d+)\s+(.*)$/))
      .filter(Boolean)
      .map((m) => [Number(m[1]), m[2]]),
  );
}

function checksOf(n) {
  // 赤・待ちがあると gh は 0 以外で終わるので、出力だけ読む
  try {
    return JSON.parse(gh("pr", "checks", String(n), "--json", "name,bucket,state"));
  } catch (e) {
    const out = e.stdout?.toString() ?? "";
    if (out.trim().startsWith("[")) return JSON.parse(out);
    if (/no checks reported/i.test(e.stderr?.toString() ?? "")) return [];
    throw new Error(`PR ${n} の check を読めない: ${e.message}`);
  }
}

/** guard-weakening の job の ::error:: の注記の本文。読めなければ null（呼ぶ側は止める側に倒す） */
function guardErrorsOf(head) {
  try {
    const runs = JSON.parse(
      gh("api", `repos/{owner}/{repo}/commits/${head}/check-runs?per_page=100`),
    ).check_runs.filter((r) => r.name === "guard-weakening");
    const id = Math.max(...runs.map((r) => r.id));
    if (!Number.isFinite(id)) return null;
    return failureMessages(
      JSON.parse(
        gh("api", "--paginate", "--slurp", `repos/{owner}/{repo}/check-runs/${id}/annotations`),
      ).flat(),
    );
  } catch {
    return null;
  }
}

function inspect(n, { patterns, holdMap, ownerApproved = false, guardPass = false }) {
  const pr = JSON.parse(
    gh(
      "pr",
      "view",
      String(n),
      "--json",
      "headRefOid,mergeStateStatus,files,body,comments,title,state",
    ),
  );
  const texts = [pr.body, ...pr.comments.map((c) => c.body)];
  const checks = checksOf(n);
  // 注記は赤が guard-weakening だけで、窓口の判断の印があるときだけ取る
  const needGuard =
    guardPass &&
    !ownerApproved &&
    checks.some((c) => c.name === "guard-weakening" && c.bucket === "fail");
  const result = classify({
    hold: holdMap.get(n) ?? null,
    checks,
    mergeState: pr.mergeStateStatus,
    files: pr.files.map((f) => f.path),
    patterns,
    texts,
    ownerApproved,
    guardPass,
    guardErrors: needGuard ? guardErrorsOf(pr.headRefOid) : null,
  });
  return { pr, result, checks };
}

function line(n, { pr, result }) {
  const detail = result.detail ? `（${result.detail}）` : "";
  // 赤・衝突は持ち主のセッションへ返すので、返す先（または欄が無いこと）を出す
  const owner = ["red", "conflict"].includes(result.verdict)
    ? ` ${ownerNote(pr.body)}`
    : "";
  return `${n} ${LABEL[result.verdict]}${detail}${owner} ${pr.title.slice(0, 40)}`;
}

/**
 * origin/master だけを取り込む（CODEOWNERS を読むため）。land を並べて回すと全部の枝の fetch が
 * 参照のロックでぶつかる（2026-12-01 の cannot lock ref）ので、master に絞り、ロックに当たれば数回やり直す
 */
function fetchMaster() {
  for (let i = 0; ; i++) {
    try {
      run("git", ["fetch", "-q", "origin", "master"]);
      return;
    } catch (e) {
      if (
        i >= 4 ||
        !/cannot lock ref|unable to update local ref/.test(
          e.stderr?.toString() ?? "",
        )
      )
        throw new Error(
          `origin/master を取り込めない: ${e.stderr?.toString().trim() || e.message}`,
        );
      sleep(5 + i * 5);
    }
  }
}

function context() {
  fetchMaster();
  const owners = run("git", ["show", "origin/master:.github/CODEOWNERS"]);
  return { patterns: codeownerPatterns(owners), holdMap: holds() };
}

function sweep() {
  const ctx = context();
  const open = JSON.parse(
    gh(
      "pr",
      "list",
      "--state",
      "open",
      "--base",
      "master",
      "--limit",
      "100",
      "--json",
      "number,headRefName,isDraft",
    ),
  ).filter((p) => !p.isDraft && /^(claude|codex)\//.test(p.headRefName));
  const seen = open.map(({ number }) => [number, inspect(number, ctx)]);
  const masterFiles = run("git", [
    "ls-tree",
    "-r",
    "--name-only",
    "origin/master",
    "--",
    "docs/db-migration/",
  ])
    .split("\n")
    .filter(Boolean);
  const clashes = migrationClashes(
    seen.map(([number, s]) => ({
      number,
      files: s.pr.files.map((f) => f.path),
    })),
    masterFiles,
  );
  for (const [number, s] of seen) {
    const c = clashes.get(number);
    console.log(
      c
        ? `${number} 番号の衝突（${c.join("、")}。-v2 で番号を振り直す） ${ownerNote(s.pr.body)} ${s.pr.title.slice(0, 40)}`
        : line(number, s),
    );
  }
}

/** CI を最大60分待つ。mergeStateStatus が UNKNOWN（計算中）の間も待つ */
function waitSettled(n, ownerApproved, guardPass) {
  let seen;
  for (let i = 0; i < 60; i++) {
    seen = inspect(n, { ...context(), ownerApproved, guardPass });
    const { verdict, detail } = seen.result;
    const waiting =
      verdict === "pending" || (verdict === "notclean" && detail === "UNKNOWN");
    if (!waiting) return seen;
    sleep(60);
  }
  return seen;
}

function mergeHead(n, head) {
  try {
    run("node", [
      "scripts/maintenance/ryujin-maker-token.js",
      "--",
      "gh",
      "pr",
      "merge",
      String(n),
      "--squash",
      "--match-head-commit",
      head,
    ]);
  } catch (e) {
    return `入れられなかった: ${e.stderr?.toString().trim() || e.message}`;
  }
  const { state } = JSON.parse(gh("pr", "view", String(n), "--json", "state"));
  return `${state} ${head}`;
}

/** e2eSelectionGate の読み取りの形: 失敗は null（呼ぶ側が止める） */
const orNull = (cmd) => (args) => {
  try {
    return run(cmd, args).trim();
  } catch {
    return null;
  }
};

/** origin/master の e2e の範囲の一覧。読めなければ null（landE2eBlock が止める） */
function masterGateConfig() {
  try {
    return JSON.parse(run("git", ["show", `origin/master:${GATE_CONFIG_PATH}`]));
  } catch {
    return null;
  }
}

/** PR の分岐元（master との merge-base）と先頭の一覧（関所の prGateConfigRemovalOnly と同じ読み方）。読めなければ null */
function prGateConfigs(head) {
  const ghOrNull = orNull("gh");
  const base = ghOrNull([
    "api",
    `repos/{owner}/{repo}/compare/master...${head}`,
    "--jq",
    ".merge_base_commit.sha",
  ]);
  if (!base || !/^[0-9a-f]{40}$/.test(base)) return null;
  const at = (ref) => {
    const raw = ghOrNull([
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/{owner}/{repo}/contents/${GATE_CONFIG_PATH}?ref=${ref}`,
    ]);
    try {
      return raw === null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  };
  return { base: at(base), head: at(head) };
}

function landOne(n, ownerApproved, guardPass) {
  const seen = waitSettled(n, ownerApproved, guardPass);
  if (seen.pr.state !== "OPEN") return `${n} ${seen.pr.state}`;
  if (seen.result.verdict !== "ok") return line(n, seen);
  const e2e = landE2eBlock({
    pr: n,
    files: seen.pr.files.map((f) => f.path),
    checks: seen.checks,
    gateConfig: masterGateConfig(),
    io: {
      ...guardIo({ gh: orNull("gh"), git: orNull("git"), root: ROOT }),
      prGateConfigs: () => prGateConfigs(seen.pr.headRefOid),
    },
  });
  if (e2e) return `${n} E2E の範囲が足りない（${e2e}） ${seen.pr.title.slice(0, 40)}`;
  while (inFreeze(hhmm())) sleep(60);
  const note = seen.result.detail ? `（${seen.result.detail}）` : "";
  return `${n} ${mergeHead(n, seen.pr.headRefOid)}${note}`;
}

function land(numbers) {
  if (numbers.length === 0 || numbers.some((n) => !Number.isInteger(n)))
    throw new Error("land には PR の番号を1つ以上名指しする");
  const ownerApproved = process.env.OWNER_APPROVED === "1";
  const guardPass = process.env.WINDOW_GUARD_PASS === "1";
  for (const n of numbers)
    console.log(`${clock()} ${landOne(n, ownerApproved, guardPass)}`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "sweep") sweep();
else if (cmd === "land") land(rest.map(Number));
else {
  console.error("使い方: window-pr.js sweep | land <番号>...");
  process.exit(2);
}
