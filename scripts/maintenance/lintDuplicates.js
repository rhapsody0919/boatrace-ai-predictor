/**
 * lintDuplicates.js - lint-changed.js --ci の jscpd の重なりを、赤と警告に分ける（HR03 第2波 RA11〜13 の詰まりの直し）。
 *
 * 赤: 重なりの片側に差分のファイルがあり、その中に新しいファイルがあるもの（今まで）。
 *     ただし差分の側が全部「移しただけ」のファイル（split-data-layer.mjs の出力そのまま。prLaneMoveOnly.js の
 *     moveOnlyPaths が from と to を返した PR）なら警告に下げる。移した字は base の殻（supabaseDataService.js）の字そのまま
 *     （正規化 this.X→X・メソッドの頭→関数の頭だけ）なので、誰も新しく写していない。正規化で base より重なりが長く見える
 *     ことはありうる（未検証）が、中身の同じコードは base に既にある。
 * 手で足した写しは今までどおり赤: 移すだけの判定は1字・1行でも足すと空集合を返す。to・from でない新しいファイルの側は下げない。
 * 警告: 差分の側が既にあるファイルだけのもの（今まで）。
 * master への push の run（judgeDuplicates の push）: 赤の重なりを赤にせず、印 [dup-on-push] つきの注記にする。別々に緑で入った
 *     PR の合成の越えは PR の側で取れず、直しの commit でも出しの止まりが解けないため（hq docs/decisions/deploy-guard.md 11/18、
 *     hq の deploy-guard が注記を拾って直しの票にする）。jscpd の結果が無い（道具の故障）は push でも赤。
 * 移すだけの判定は pr-lane.js（H3・H9 を外す）とここの2か所で使う。prLaneMoveOnly.js を直すと両方に効く。
 * 設定（config/pr-path-rules.json の moveOnly）は head の作業ツリーから読む（lint-changed.js 自身も head から走る。
 * 設定は CODEOWNERS と H の対象で、判定は殻の名前と to の頭2行の注釈に固定）。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { moveOnlyPaths, moveOnlyReason } from "./prLaneMoveOnly.js";

/** lint-changed.js の changed（{ file, oldFile, added }）を、moveOnlyPaths の changes（{ status, path }）に直す */
export const toChanges = (changed) =>
  changed.map(({ file, oldFile, added }) => ({
    status: added ? "A" : oldFile !== file ? "R" : "M",
    path: file,
  }));

/**
 * 移しただけのファイルの集合。違えば・読めなければ空（下げない＝安全側）
 * @param {{from: string, to: string[]}|undefined} moveOnly config/pr-path-rules.json の moveOnly
 * @param {{file: string, oldFile: string|null, added: boolean}[]} changed
 * @param {(side: "base"|"head", path: string) => string|null} readText
 */
export const movedFiles = (moveOnly, changed, readText) =>
  moveOnlyPaths(moveOnly, toChanges(changed), readText);

/** lint-changed.js の木の読み方: base は merge-base の git の木、head は作業ツリー（lint-changed は作業ツリーを見るため） */
export const treeReader = (root, base) => (side, p) => {
  try {
    return side === "base"
      ? execFileSync("git", ["show", `${base}:${p}`], {
          cwd: root,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      : fs.readFileSync(path.join(root, p), "utf8");
  } catch {
    return null;
  }
};

/** config/pr-path-rules.json の moveOnly（pr-lane.js の loadMoveOnly と同じ所。pr-lane.js は import すると重いので読むだけ写す） */
export const loadMoveOnly = (root) => {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(root, "config/pr-path-rules.json"), "utf8"),
    ).moveOnly;
  } catch (e) {
    throw new Error(
      `config/pr-path-rules.json の moveOnly が読めない: ${e.message}`,
    );
  }
};

/** to の形のファイルを足したのに移すだけと見なさないときの理由（作者が「本物の重なり」と見分けるため）。ほかは null */
export const notMovedReason = (moveOnly, changed, readText) => {
  const toLike = changed.some(
    ({ file, added }) =>
      added && (moveOnly?.to ?? []).some((p) => new RegExp(p).test(file)),
  );
  return toLike ? moveOnlyReason(moveOnly, toChanges(changed), readText) : null;
};

/**
 * @param {{lines: number, firstFile: {name: string, start: number, end: number}, secondFile: {name: string, start: number, end: number}}[]} duplicates jscpd の json の duplicates
 * @param {Map<string, {added: boolean}>} byFile 差分のファイル
 * @param {Set<string>} moved 移しただけのファイル
 * @returns {{errors: string[], warnings: string[]}}
 */
export function classifyDuplicates(duplicates, byFile, moved) {
  const errors = [];
  const warnings = [];
  for (const d of duplicates) {
    const sides = [d.firstFile, d.secondFile];
    const hit = sides.filter((s) => byFile.has(s.name));
    if (hit.length === 0) continue;
    const text = `重なり ${d.lines} 行: ${sides.map((s) => `${s.name}:${s.start}-${s.end}`).join(" と ")}`;
    if (!hit.some((s) => byFile.get(s.name).added)) warnings.push(text);
    else if (hit.every((s) => moved.has(s.name)))
      warnings.push(`${text}（移しただけ。base の殻の字そのまま）`);
    else errors.push(text);
  }
  return { errors, warnings };
}

/**
 * 手元（GitHub Actions の外）で jscpd を省いてよいか。赤は差分に足したファイルの側の重なりだけ（classifyDuplicates）で、
 * jscpd が見るのは dirs の中の JS だけ。だから dirs の中に足した JS が無い差分は赤になりえない（道具の故障の赤を除く）。
 * jscpd は毎回全体（約3100本・21MB）を読み、CI で約35秒・手元の負荷下で10分を越えた（2026-12-02）。
 * 既にあるファイルの重なりの警告は CI が出す。CI では常に回す（警告と push の run の注記のため）
 * @param {{file: string, added: boolean}[]} changed lint-changed.js の差分
 * @param {string[]} dirs jscpd に渡す所（lint-changed.js の GRAPH_DIRS）
 * @param {boolean} inActions GitHub Actions の中か
 */
export const canSkipJscpdLocally = (changed, dirs, inActions) =>
  !inActions &&
  !changed.some(
    ({ file, added }) =>
      added &&
      /\.(js|jsx|mjs|cjs)$/.test(file) &&
      dirs.some((d) => file.startsWith(`${d}/`)),
  );

/**
 * 手元で jscpd を回す方針。手元（GitHub Actions の外）は既定で回さず、重なりは CI が見る。
 * 赤は「重なりの片側が差分の新規ファイル」で、相手側は木のどこにでもありうる。だから相手を絞ると取りこぼし、
 * 正しい絞り方は無い（全体は約3100本・手元の負荷下で10分超、CI で約35秒。2026-12-21 に4本が同時に40分超）。
 * JSCPD_LOCAL=1 で手元でも全体に回せる。CI の振る舞いは変えない。
 * @param {{inActions: boolean, env: Record<string, string|undefined>}} a
 * @returns {{run: boolean, reason: string|null}} run が false のとき reason を1行出す
 */
export const jscpdLocalPolicy = ({ inActions, env }) => {
  if (inActions || env.JSCPD_LOCAL === "1") return { run: true, reason: null };
  return {
    run: false,
    reason:
      "jscpd: 手元では回さない（足したファイルの重なりは相手が木のどこにもありえ、全体を読むため重い。CI が見る。手元で回すなら JSCPD_LOCAL=1）",
  };
};

/** master への push の run の重なりの注記の印。hq の deploy-guard がこの字と「重なり N 行: a:s-e と b:s-e」を拾う（字を変えるなら hq も直す） */
export const DUP_ON_PUSH = "[dup-on-push]";

/**
 * jscpd の結果を赤・警告・注記に分ける。
 * @param {{report: {duplicates: object[]}|null, status: number|null, byFile: Map<string, {added: boolean}>, moved: Set<string>, push: boolean}} a
 *   report は jscpd の json（無ければ null）、status は jscpd の終了コード、push は master への push の run か
 * @returns {{errors: string[], warnings: string[], notes: string[]}}
 */
export function judgeDuplicates({ report, status, byFile, moved, push }) {
  if (!report)
    return {
      errors: [`jscpd の結果が無い（終了コード ${status}）`],
      warnings: [],
      notes: [],
    };
  const dup = classifyDuplicates(report.duplicates, byFile, moved);
  if (!push) return { ...dup, notes: [] };
  return {
    errors: [],
    warnings: dup.warnings,
    notes: dup.errors.map((e) => `${DUP_ON_PUSH} ${e}`),
  };
}
