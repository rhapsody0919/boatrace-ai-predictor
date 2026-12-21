/**
 * verify-code-pitfalls.js - 文で書かれていただけの落とし穴のうち、CSS の値で機械に見られる物を試験にする（ZB03 ①、BOA-1454）。
 * ファイルを読むだけで、ネットワークにも DB にも接続しない。読むのは src/ の *.css だけ（JS・JSX の本文は読まない）。
 *
 * 決まり（正本はこの verify、ADR-0073 追記。旧 rules の component-reuse.md「CSS」。BOA-460・527・528 で3回再発）:
 *   件数がデータで変わるグリッドに `repeat(auto-fill, ...)` や固定列数 `repeat(N, ...)` を使わない。
 *   件数が少ない日にだけ崩れ、本番のその日の件数しか見ない検査では見つからないため。
 *
 * 判定: src/ の *.css の `repeat(auto-fill,` と `repeat(<数>,` の出現を、全体の件数で数える（ファイル全体に当てるので、
 *   改行をまたぐ書き方・1行に2つも数える）。
 *   - FROZEN（今ある行の数）より増えたら失敗。ファイル単位でなく全体の件数（置き場が変わっても赤にしない）
 *   - 減ったら成功のまま「FROZEN を下げる」と出す（直した分を戻させない）
 *   今ある行は件数が固定のグリッドも混ざり、機械では分けられないので数で凍結する。
 * 起動のたびに純関数の自己試験（文字列だけを与える）を先に回し、落ちたら失敗にする。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
// origin/master 5559fbe8c で数えた出現の数（2026-11-12）。減らしたら下げる。増やさない
// 2026-12-16 オーナー承認で 53→55（どちらも件数がデータで変わらない格子）:
//   /my の会場マップ（#4995）の 1R〜12R の札は固定12個で、2段×6列の等幅が要る
//   /my のカードの大きさ（案1.5）は内部6列の格子に span で幅を選ぶ（1/3・1/2・2/3・全幅）
// 2026-12-20 取りまとめ承認で 55→56: /my の好きな位置に置く格子（4a）は x・y・幅・高さの座標の 12 列で、件数で変わらない（ADR-0108 の追記）
// 2026-12-20 取りまとめ承認で 56→59: /my のオッズ部品（レーン C）の3連単。1着ごとのブロックは艇の数（6）で並べ、枠の幅で 6列・3列に、
//   狭いときは組番と値を 2列×10 に置く。列の数は艇の数と設計（design.md §5）で決まり、データの件数では増えない（欠場艇で空く列が出るだけ）
const FROZEN = 59;
const PATTERN = /repeat\(\s*(?:auto-fill|\d+)\s*,/g;
const HOW_TO_FIX =
  "件数がデータで変わるグリッドは auto-fit にし、列数の上限は DigestCardGrid.css の calc() 方式にする。件数を差し替える再現テストを e2e/layout/ の *-layout.spec.js に足す（AGENTS.md「PR の決まり」）";

const walk = (dir, ext) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const child = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === "node_modules" ? [] : walk(child, ext);
    return d.name.endsWith(ext) ? [child] : [];
  });

// 純関数: [{file, text}] → 当たり [{file, lineNo, line}]（出現ごとに1件。行は出現の始まりの行）
export const findHits = (sources) =>
  sources.flatMap(({ file, text }) => {
    const lines = text.split("\n");
    return [...text.matchAll(PATTERN)].map((m) => {
      const lineNo = text.slice(0, m.index).split("\n").length;
      return { file, lineNo, line: lines[lineNo - 1].trim() };
    });
  });

// 純関数: 当たった行と凍結の数 → {ok, lines}
export const judge = (hits, frozen) => {
  if (hits.length > frozen) {
    return {
      ok: false,
      lines: [
        `verify-code-pitfalls: NG（固定列・auto-fill のグリッドが ${hits.length} 件。凍結 ${frozen} 件より ${hits.length - frozen} 件増えた）`,
        "  増えた所は `git diff origin/master -- '*.css'` の repeat( で探す。全件:",
        ...hits.map(({ file, lineNo, line }) => `  - ${file}:${lineNo}  ${line.slice(0, 120)}`),
        `  直し方: ${HOW_TO_FIX}`,
        "  件数が固定のグリッド（常に2列等）で増やすなら、その理由を PR 本文に書き、この verify の FROZEN を上げる",
      ],
    };
  }
  const lower = hits.length < frozen ? `。${frozen - hits.length} 件減ったので FROZEN を ${hits.length} に下げる` : "";
  return { ok: true, lines: [`verify-code-pitfalls: OK（固定列・auto-fill のグリッド ${hits.length} 件、凍結 ${frozen} 件${lower}）`] };
};

const selfTest = () => {
  const css = [
    ".a { grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }",
    ".b { grid-template-columns: repeat( 3 , 1fr); }",
    ".c { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }",
    ".d { grid-template-columns: 1fr 1fr; }",
    ".e { grid-template-columns: repeat(",
    "  auto-fill, minmax(1px, 1fr)); }",
  ].join("\n");
  const hits = findHits([{ file: "x.css", text: css }]);
  const checks = [
    ["auto-fill・固定列・改行をまたぐ形を数え、auto-fit は数えない", hits.map((h) => h.lineNo).join() === "1,2,5"],
    ["1行に2つあれば2件", findHits([{ file: "y.css", text: "repeat(2, 1fr) repeat(auto-fill, 1fr)" }]).length === 2],
    ["凍結より多いと失敗", judge(hits, 2).ok === false],
    ["凍結と同じなら成功", judge(hits, 3).ok === true],
    ["凍結より少ないと成功で下げるよう出す", judge(hits, 4).ok === true && judge(hits, 4).lines[0].includes("下げる")],
  ];
  return checks.filter(([, pass]) => !pass).map(([name]) => name);
};

const main = () => {
  const broken = selfTest();
  if (broken.length > 0) {
    console.error(`verify-code-pitfalls: 自己試験が落ちた（${broken.join("・")}）`);
    process.exit(1);
  }
  const sources = walk(path.join(ROOT, "src"), ".css").map((abs) => ({
    file: path.relative(ROOT, abs),
    text: fs.readFileSync(abs, "utf8"),
  }));
  const { ok, lines } = judge(findHits(sources), FROZEN);
  (ok ? console.log : console.error)(lines.join("\n"));
  if (!ok) process.exit(1);
};

// /tmp 等の symlink の下から起動しても main が走るよう、両方を realpath で比べる（走らないと無出力の偽の緑）
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
