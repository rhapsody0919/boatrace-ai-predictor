/**
 * e2eSelectInputs.js - 選ぶ関数（./e2eSelect.js の selectE2eSpecs）に渡す材料を、作業の木から集める（設計 docs/design/e2e-selected-scope/design.md 2章、段 B）。
 *   - nodeImports: spec が Node 側で読む src・docs（相対の import の閉包と、"../docs/…" の文字）
 *   - importers:   src のファイル → それを直に import する src のファイル（定数だけ読む画面の漏れを塞ぐ）
 *   - specFiles:   今ある spec（消えた spec を選ばない）
 * e2e-scope.js から base の側の写しとして呼ぶので、import は同じディレクトリの2つ（./e2eSelect.js・./relativeImportGraph.js）と node の組み込みだけ。
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import {
  changedLocaleKeys,
  cssChange,
  cssClasses,
  nodeSrcSpecifiers,
} from "./e2eSelect.js";
import {
  codeFiles,
  fsIo,
  reach,
  relativeSpecs,
  resolveSpec,
} from "./relativeImportGraph.js";

/** 常に流す入口（トップ・レース1件・/today・/my。設計 2章の「入口の smoke 数本」、選び方は目安で根拠なし） */
export const MUST_RUN = [
  "smoke/home.spec.js",
  "smoke/race-detail-basic-1.spec.js",
  "today-ai-picks.spec.js",
  "my-dashboard-add.spec.js",
];

const rel = (root, abs) => path.relative(root, abs).split(path.sep).join("/");

/** e2e/ の下の spec（e2e/ からの相対） */
export function listSpecs(root) {
  return readdirSync(path.join(root, "e2e"), { recursive: true })
    .map((f) => String(f).split(path.sep).join("/"))
    .filter((f) => f.endsWith(".spec.js"))
    .sort();
}

/** spec の指定（`../src/x`・`/src/x`・`../docs/x`）→ 木の中の絶対パス。解けなければ null */
function resolveFromSpec(root, specAbs, specifier, io) {
  if (specifier.startsWith("/"))
    return resolveSpec(path.join(root, "_"), `.${specifier}`, io);
  const p = resolveSpec(specAbs, specifier, io);
  if (p) return p;
  const plain = path.resolve(path.dirname(specAbs), specifier);
  return io.isFile(plain) ? plain : null;
}

/**
 * 差分の中身から作る材料: 足したファイル・訳の変えたキー・CSS の変えた規則
 * @param {string[]} changed
 * @param {{ base: (file: string) => string | null, head: (file: string) => string | null }} read 無いファイルは null
 */
export function gatherDiffInputs(changed, read) {
  const added = [];
  const localeKeys = {};
  const cssChanges = {};
  for (const file of changed) {
    const [before, after] = [read.base(file), read.head(file)];
    if (before === null && after !== null) added.push(file);
    if (/^src\/locales\/.+\.json$/.test(file))
      localeKeys[file] = changedLocaleKeys(before, after);
    if (/^src\/.+\.css$/.test(file))
      cssChanges[file] = cssChange(before, after);
  }
  return { added, localeKeys, cssChanges };
}

/** src の CSS から、クラス → それをセレクタに持つファイル */
function cssOwnersOf(root) {
  const owners = {};
  for (const f of readdirSync(path.join(root, "src"), { recursive: true })) {
    const file = `src/${String(f).split(path.sep).join("/")}`;
    if (!file.endsWith(".css")) continue;
    for (const c of cssClasses(fsIo.read(path.join(root, file))))
      (owners[c] ??= []).push(file);
  }
  return owners;
}

/**
 * @param {string} root 作業の木の根（絶対パス）
 * @param {{ io?: import("./relativeImportGraph.js").GraphIo, specs?: string[], srcFiles?: string[] }} [options]
 *   specs・srcFiles を渡せば木を歩かない（試験で作った木を渡すため。srcFiles は絶対パス）
 */
export function gatherSelectInputs(root, { io = fsIo, specs, srcFiles } = {}) {
  const specFiles = specs ?? listSpecs(root);
  const nodeImports = {};
  for (const spec of specFiles) {
    const abs = path.join(root, "e2e", spec);
    const starts = nodeSrcSpecifiers(io.read(abs))
      .map((s) => resolveFromSpec(root, abs, s, io))
      .filter(Boolean);
    if (starts.length === 0) continue;
    const files = [...reach(starts, io).via.keys()]
      .map((f) => rel(root, f))
      .filter((f) => /^(src|docs)\//.test(f));
    if (files.length > 0) nodeImports[spec] = [...new Set(files)].sort();
  }
  const importers = {};
  for (const abs of srcFiles ?? codeFiles(path.join(root, "src"))) {
    const from = rel(root, abs);
    for (const { spec } of relativeSpecs(io.read(abs))) {
      const to = resolveSpec(abs, spec, io);
      if (!to) continue;
      const key = rel(root, to);
      (importers[key] ??= []).push(from);
    }
  }
  const cssOwners = srcFiles ? {} : cssOwnersOf(root);
  return { specFiles, nodeImports, importers, cssOwners, mustRun: MUST_RUN };
}
