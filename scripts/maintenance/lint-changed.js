#!/usr/bin/env node
/**
 * lint-changed.js - 差分のファイルだけに eslint（と大きさ・複雑さの線）を掛け、CI では循環の import と重複のコードも見る。
 * `npm run verify`（＝verify:ci＋これ）と、Quality Gates の verify の job から呼ぶ。
 * 設計: hq の drafts/harness-redesign-20261107.md の T3（verify＝verify:ci＋差分の eslint。編集ごとの hook の代わり）・
 *       T5（max-lines・complexity は差分のファイルだけ、no-cycle は CI の dependency-cruiser、jscpd も差分だけ、試験の差分の警告）
 *
 * 差分: --base（既定 origin/master）と HEAD の merge-base から、作業ツリーまで（コミット前の変更と未追跡のファイルを含む）。
 *       master への push（GITHUB_EVENT_NAME=push）は HEAD^1 から。
 * --ci の大きさ（max-lines・complexity）は eslint でなく lintTrees.js の判定（関数の単位の AST hash を base と比べる）。
 *
 * 失敗にするもの:
 *   - 差分の JS（.js・.jsx・.mjs・.cjs）の eslint のエラー（eslint.config.js の設定のまま）
 *   - 新しいファイルが max-lines・complexity の線を越える
 *   - 既にあるファイルが、この差分で max-lines の線を越えた（base で線の内だった）
 *   - --ci: src・scripts・api に循環の import がある（dependency-cruiser の no-circular、lintDepTree.js。全体で0件を保つ）
 *   - --ci: 依存の向きの違反が例外の表 dependency-exceptions.json とちょうど合わない・表が増えた（lintDepTree.js）
 *   - --ci: 新しいファイルが、ほかのコードと15行以上重なる（jscpd）。split-data-layer.mjs の出力そのままの PR で、
 *     差分の側が全部移しただけのファイルの重なりは警告（base の殻の字そのまま。lintDuplicates.js）。
 *     master への push の run では赤にせず [dup-on-push] の注記にする（hq が直しの票にする。jscpd の結果が無いのは赤のまま）。
 *     手元（GitHub Actions の外）では回さない（相手は木のどこにもありえ、全体は重い。CI が見る。JSCPD_LOCAL=1 で回す。jscpdLocalPolicy）。足した JS が無ければ JSCPD_LOCAL=1 でも省く（canSkipJscpdLocally）
 * 警告だけ（失敗にしない）:
 *   - 既にあるファイルの complexity の越え・既に線を越えていたファイルの max-lines
 *   - --ci: 既にあるファイルの重なり
 *   - src の差分があるのに、試験の差分（e2e/・verify-*・*.test.*・*.spec.*）が無い
 *
 * 使い方:
 *   node scripts/maintenance/lint-changed.js                       # 手元（eslint と試験の差分の警告）
 *   node scripts/maintenance/lint-changed.js --ci                  # CI（加えて dependency-cruiser・jscpd。npx で取るのでネットワークが要る）
 *   node scripts/maintenance/lint-changed.js --base=origin/master
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import {
  canSkipJscpdLocally,
  jscpdLocalPolicy,
  judgeDuplicates,
  loadMoveOnly,
  movedFiles,
  notMovedReason,
  treeReader,
} from "./lintDuplicates.js";
import { runSizeGate } from "./lintTrees.js";
import { runWithCacheGate } from "./withCacheGate.js";
import { findPcGaps } from "./pcCssGate.js";
import { findMobileOnlyApprovals } from "./pcApprovalGate.js";
import { runDepTreeGate } from "./lintDepTree.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

// 線の値は目安（根拠なし）。よく使われる値から取った。実測で合わなければ直す
const MAX_LINES = 400;
const MAX_COMPLEXITY = 15;
const DUP_MIN_LINES = 15; // jscpd の重なりの最小の行数（目安・根拠なし）
// 版は package.json の devDependencies と同じに固定する。npx は --no で手元の node_modules（無ければ npm の
// キャッシュ）の同じ版だけを使い、ネットワークから取らない（CI03・BOA-1492。版が無ければ止まる）
const JSCPD = "jscpd@4.3.0";
const GRAPH_DIRS = ["src", "scripts", "api"];

const args = process.argv.slice(2);
const ci = args.includes("--ci");
const baseRef =
  args.find((a) => a.startsWith("--base="))?.split("=")[1] ?? "origin/master";

const git = (...a) =>
  execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trimEnd();
const lines = (text) => text.split("\n").filter(Boolean);
const isJs = (f) => /\.(js|jsx|mjs|cjs)$/.test(f);
const lineCount = (text) =>
  text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

const isPush = process.env.GITHUB_EVENT_NAME === "push";
const mergeBase = (() => {
  try {
    // master への push は squash だけなので親が base（merge-base だと HEAD になり差分が空）
    if (isPush) return git("rev-parse", "HEAD^1");
    return git("merge-base", baseRef, "HEAD");
  } catch (e) {
    console.error(
      `lint-changed: NG（${baseRef} との merge-base が取れない。git fetch origin master をしてから回す）: ${e.message}`,
    );
    process.exit(2);
  }
})();

// [{ file, oldFile, added }]（消したファイルは除く）
const changed = [
  ...lines(git("diff", "--name-status", "-M", mergeBase)).flatMap((row) => {
    const [status, a, b] = row.split("\t");
    if (status.startsWith("D")) return [];
    if (status.startsWith("R")) return [{ file: b, oldFile: a, added: false }];
    return [{ file: a, oldFile: a, added: status.startsWith("A") }];
  }),
  ...lines(git("ls-files", "--others", "--exclude-standard")).map((f) => ({
    file: f,
    oldFile: null,
    added: true,
  })),
].filter(({ file }) => fs.existsSync(path.join(ROOT, file)));

const byFile = new Map(changed.map((c) => [c.file, c]));
const baseLineCount = ({ oldFile, added }) =>
  added ? null : lineCount(git("show", `${mergeBase}:${oldFile}`));

const errors = [];
const warnings = [];
const notes = []; // 赤にしない印つきの注記（push の run の重なり。lintDuplicates.js の judgeDuplicates）

// --- eslint（差分の JS だけ）
const eslint = new ESLint({
  cwd: ROOT,
  overrideConfig: {
    rules: {
      "max-lines": ["warn", { max: MAX_LINES }],
      complexity: ["warn", MAX_COMPLEXITY],
    },
  },
});
const jsFiles = [];
for (const { file } of changed.filter((c) => isJs(c.file))) {
  if (!(await eslint.isPathIgnored(path.join(ROOT, file)))) jsFiles.push(file);
}
const results = jsFiles.length
  ? await eslint.lintFiles(jsFiles.map((f) => path.join(ROOT, f)))
  : [];

const SIZE_RULES = new Set(["max-lines", "complexity"]);
for (const r of results) {
  const rel = path.relative(ROOT, r.filePath);
  const info = byFile.get(rel);
  for (const m of r.messages) {
    const where = `${rel}:${m.line ?? 0}`;
    const text = `${where} ${m.message}${m.ruleId ? ` (${m.ruleId})` : ""}`;
    if (!SIZE_RULES.has(m.ruleId)) {
      (m.severity === 2 ? errors : warnings).push(`eslint ${text}`);
      continue;
    }
    if (ci) continue; // --ci の大きさは lintTrees.js の判定に任せる
    const crossed =
      m.ruleId === "max-lines" &&
      !info.added &&
      baseLineCount(info) <= MAX_LINES;
    if (info.added || crossed) {
      errors.push(
        `線 ${text}${crossed ? "（この差分で線を越えた）" : "（新しいファイル）"}`,
      );
    } else {
      warnings.push(`線 ${text}（既にあるファイル。分けられるなら分ける）`);
    }
  }
}

// --- src の差分に試験の差分が伴うか（警告だけ）
const isTest = (f) =>
  f.startsWith("e2e/") ||
  /(^|\/)verify-[^/]+\.(js|mjs|cjs|sh)$/.test(f) ||
  /\.(test|spec)\.[cm]?jsx?$/.test(f) ||
  f.includes("/__tests__/");
const srcChanged = changed.filter(
  (c) => c.file.startsWith("src/") && !isTest(c.file),
);
if (srcChanged.length > 0 && !changed.some((c) => isTest(c.file))) {
  warnings.push(
    `試験の差分が無い: src を ${srcChanged.length} ファイル変えたが、e2e/・verify-*・*.test.*・*.spec.* の変更が無い（要らないなら PR 本文に理由を書く）`,
  );
}

// --- PC（1200px 以上）を考えた印（ハーネス 層3、docs/reference/design-system.md の「PC（1200px 以上）」）
{
  const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
  const addedLines = ({ file, added }) =>
    added ? read(file).split("\n") : lines(git("diff", "-U0", mergeBase, "--", file)).filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));
  const pick = (re) => changed.filter((c) => re.test(c.file)).map((c) => ({ path: c.file, added: c.added, content: read(c.file), addedLines: addedLines(c) }));
  for (const g of findPcGaps(pick(/^src\/.*\.css$/)))
    errors.push(`${g.path}（${g.reason}）: PC（1200px 以上）の形を決めた印が無い。1200px 以上の @media の節か、頭の注釈に「pc: <型の名前>」か「pc: 変えない（<理由>）」を書く`);
  for (const g of findMobileOnlyApprovals(pick(/^docs\/design\/.+\/approved\.md$/i)))
    errors.push(`${g.path}: 画像（${g.images.join("・")}）を足したが PC の画像が無い。1440 の画像（名前に 1440・1920・pc）を足すか、「PC: 対象外（<理由>）」の行を足す`);
}

let jscpdSkipped = false;
let jscpdHeldBack = false;
if (ci) {
  // --- 大きさ（関数の単位の AST hash を base と比べる）
  const size = runSizeGate({ cwd: ROOT, base: mergeBase, changed });
  size.log.forEach((l) => console.log(l));
  errors.push(...size.errors);
  warnings.push(...size.warnings);

  // --- withCache の呼び出し（減る向きだけの表、ADR-0126）
  const cached = runWithCacheGate({ cwd: ROOT, base: mergeBase });
  cached.log.forEach((l) => console.log(l));
  errors.push(...cached.errors);
  warnings.push(...cached.warnings);

  // --- 依存の向き（dependency-cruiser を HEAD に回し、違反が例外の表にちょうどあるか）・src/utils の新しいファイル
  const dep = runDepTreeGate({ cwd: ROOT, base: mergeBase, changed });
  dep.log.forEach((l) => console.log(l));
  errors.push(...dep.errors);
  warnings.push(...dep.warnings);

  // --- 重複のコード（jscpd。全体を見て、差分のファイルが片側にある重なりだけを出す）
  const inActionsRun = process.env.GITHUB_ACTIONS === "true";
  const skipJscpd = canSkipJscpdLocally(changed, GRAPH_DIRS, inActionsRun);
  jscpdSkipped = skipJscpd && changed.some((c) => isJs(c.file));
  const localPolicy = jscpdLocalPolicy({ inActions: inActionsRun, env: process.env });
  jscpdHeldBack = !skipJscpd && !localPolicy.run && changed.some((c) => isJs(c.file));
  if (jscpdHeldBack) console.log(localPolicy.reason);
  if (jscpdSkipped)
    console.log(
      `jscpd: 手元では回さない（${GRAPH_DIRS.join("・")} に足した JS が無く、赤になりえない。既にあるファイルの重なりの警告は CI が出す）`,
    );
  if (!skipJscpd && localPolicy.run && changed.some((c) => isJs(c.file))) {
    const outDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "lint-changed-jscpd-"),
    );
    const res = spawnSync(
      "npx",
      [
        "--no",
        "--",
        JSCPD,
        ...GRAPH_DIRS,
        "--format",
        "javascript,jsx",
        "--min-lines",
        String(DUP_MIN_LINES),
        "--ignore",
        "**/__fixtures__/**,**/node_modules/**",
        "--reporters",
        "json",
        "--output",
        outDir,
        "--silent",
      ],
      { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] },
    );
    const reportPath = path.join(outDir, "jscpd-report.json");
    if (!fs.existsSync(reportPath)) {
      errors.push(
        ...judgeDuplicates({ report: null, status: res.status, push: isPush })
          .errors,
      );
    } else {
      const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      // split-data-layer.mjs の出力そのままの PR は、移したファイルの側の重なりを警告に下げる（lintDuplicates.js）
      const moveOnly = loadMoveOnly(ROOT);
      const readText = treeReader(ROOT, mergeBase);
      const moved = movedFiles(moveOnly, changed, readText);
      if (moved.size > 0)
        console.log(
          `jscpd: 移しただけのファイル ${moved.size} 本（prLaneMoveOnly.js）`,
        );
      const why =
        moved.size > 0 ? null : notMovedReason(moveOnly, changed, readText);
      if (why)
        console.log(
          `jscpd: 移しただけと見なさない（重なりは下げない）: ${why}`,
        );
      const dup = judgeDuplicates({ report, byFile, moved, push: isPush });
      errors.push(...dup.errors);
      warnings.push(...dup.warnings);
      notes.push(...dup.notes);
    }
  }
}

const inActions = process.env.GITHUB_ACTIONS === "true";
// 注記は警告より先に出す（GitHub の注記は step ごとに数の上限があり、後ろが落ちるため）
notes.forEach((n) =>
  console.warn(inActions ? `::warning::${n}` : `注記: ${n}`),
);
warnings.forEach((w) =>
  console.warn(inActions ? `::warning::${w}` : `警告: ${w}`),
);
if (errors.length > 0) {
  console.error(`lint-changed: NG（${errors.length} 件）`);
  errors.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}
console.log(
  `lint-changed: OK（差分 ${changed.length} ファイル・eslint ${jsFiles.length} ファイル・警告 ${warnings.length} 件${notes.length ? `・注記 ${notes.length} 件` : ""}${ci ? (jscpdSkipped ? "・依存の向きを見た（jscpd は手元では省いた）" : jscpdHeldBack ? "・依存の向きを見た（jscpd は CI が見る）" : "・依存の向きと jscpd も見た") : ""}）`,
);
