/**
 * verifyPrPick.js - run-verify-pr.js が除く一覧（verify-pr-skip.json）の verify のうち、差分に関わる物を選ぶ。
 * 関わる: 差分のファイルが、その verify から相対 import で届くファイル（verify 自身を含む。scripts/lib/relativeImportGraph.js の reach）か、
 * 差分のファイルの名（basename）が、その verify か届く scripts/maintenance/ の下のコード（verifyData 等）の本文に字として出る（`new URL(\`../../docs/db-migration/${f}\`)` の
 * ようにテンプレートで読む SQL は import では辿れないため。同じ名の別のファイルで余分に回るのは安全側の誤りとして許す。
 * 閉包の全部で探すと、scripts/lib の注釈に名が出るだけの物まで拾うので、名を探すのは verify の側の本文だけ）。
 * 除く一覧は CI で遅い物（PGlite 等）なので、手元では差分に関わるときだけ回し、残りは CI に任せる（system-architect 2026-12-02）。
 */
import path from "node:path";
import { CODE, fsIo, reach } from "../lib/relativeImportGraph.js";

/**
 * @param {string[]} scripts 除く一覧の verify の名（scripts/maintenance/ の下）
 * @param {string[]} changed 差分のファイル（リポジトリの根からの相対パス）
 * @param {{ root: string, io?: import("../lib/relativeImportGraph.js").GraphIo }} opts
 * @returns {{ script: string, why: string }[]} 回す verify と、関わった差分のファイル
 */
export function touchedSkipped(scripts, changed, { root, io = fsIo }) {
  if (changed.length === 0) return [];
  const own = path.join(root, "scripts/maintenance") + path.sep;
  const changedAbs = new Map(changed.map((f) => [path.resolve(root, f), f]));
  const names = [...new Set(changed.map((f) => path.basename(f)))];
  return scripts.flatMap((script) => {
    const start = path.join(root, "scripts/maintenance", script);
    if (!io.isFile(start)) return [];
    const { via } = reach([start], io);
    const hitFile = [...via.keys()].find((p) => changedAbs.has(p));
    if (hitFile) return [{ script, why: changedAbs.get(hitFile) }];
    const texts = [...via.keys()].filter((p) => CODE.test(p) && p.startsWith(own)).map((p) => io.read(p));
    const hitName = names.find((n) => texts.some((t) => t.includes(n)));
    return hitName ? [{ script, why: `${hitName}（名が本文に出る）` }] : [];
  });
}
