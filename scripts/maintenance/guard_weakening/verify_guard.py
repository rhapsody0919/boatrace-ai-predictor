#!/usr/bin/env python3
"""verify-* の守りを2つに分ける判定（drafts/verify-redesign-20261109.md v2、オーナー 11/9『代案の形で進めてよい』、docs/decisions/ryujin-boundary.md）。
maker-dispatch の guarded（scripts/maintenance/verify-*）に当たった差分のうち、次だけを「人へ回さない」パスとして返す。標準ライブラリだけ。

① 新しい verify-*.js の追加（status A）と、verify-registry.json への行の追加だけの変更。機械の確かめ:
   新しい verify が通る・常に緑でない（製品のファイルごとに変異を1つは落とす、HR34）・registry の JSON が読めて既存の行が変わっていない・新しい verify が src/ api/ の本文を fs で読まない（CSS の値・locales は許す。
   本文の静的な確かめで目安。fs の書き・child_process・ネットワークの語も落とす）
② 今ある verify-*.js の変更・削除（M・D）。製品のファイル（その verify が import・読む src/ api/ scripts/ の物。verify 自身は除く）に @babel/parser で振る舞いを変える変異
   （比べる演算子の反転・&&↔||・戻り値を null に・数値の定数を変える・文の削除）を作り、「旧の verify（origin/master の版）で落ちた変異 ⊆ 新の verify で落ちた変異」なら通す。
   変異が作れない・製品のファイルが見つからない・基準（変異なし）で旧か新が落ちる・node_modules が無いときは通さない（止める側）
   結果の型（record.mutation[].outcome）: ok・weakened（弱め）のほか、旧の verify が PR の木で通らない赤を split（分けよ: verify の変更を前段の PR へ）・
   rule_change（決まりの変更: 人が見る）・old_red_on_base（比べられない）に分ける（old_red。どれも通さない）。
   rule_change のうち落とす変異の数が減らず確かめの形の数も減らない物は rule_change_kept（11/25 オーナー yes、A2。龍神の CI では警告）
   incomparable（比べられない・人が見る。11/20 オーナー yes、drafts/hr34-guard-false-red-20261120.md）: base の実の木（base_ref）で、旧の verify が製品を import しない・
   変異なしで通らない・変異を1つも落とさないとき。excused には入れず（hq は人行きのまま）、Verdict.incomparable に文を入れる（龍神の CI は警告にして赤にしない）。
   確かめの形の数（throw・exit・push・assert 系・リテラル）が旧より減った・早抜けや catch が増えた物は static_fewer（弱めの疑い）で赤のまま。
   取りこぼしは旧・新を1回ずつ回し直し、旧が通れば数えず（flaky_old）、旧が落とし新も落とせば flaky_new（揺れる verify。弱めと言わないが通さない）

verify の実行は macOS の sandbox-exec（ネットワーク拒否・fs の書きは「worktree のコピー」と TMPDIR の一時の場所だけ・読みと子プロセスの起動は許す。ただし鍵の場所と Keychain の口は拒む）。
node --permission は使わない（vite の import・module.register・child_process が落ち、龍神の renderJsx 経由の試験や spawnSync の旧 verify が動かないため、11/9 ops 審査 P0-1）。
sandbox-exec が無い環境では判定を出さず止める側。静的な確かめ（①）は今も多重の防御として残す。
使い方: evaluate(repo, changes, master_text, cfg) -> Verdict。changes は {パス: A|M|D}（git diff --name-status --no-renames origin/master）。"""
from __future__ import annotations

import contextlib
import difflib
import hashlib
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, FrozenSet, Iterable, List, Mapping, Optional, Sequence, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mut_lock as ml  # noqa: E402  変異のロック（道具が自分で取る、外で mkdir しない）

Json = Dict[str, object]
VERIFY_RE = re.compile(r"scripts/maintenance/verify-[^/]+\.js")
REGISTRY = "scripts/maintenance/verify-registry.json"
# verify の本の置き場（龍神 11/18 の verify 分割。verify-*.js が静的な相対 import で読む試しの本・fixture）。ops 審査 20261118-165852 §1 P1:
# ここだけを変える PR は変異検査の外で、fixture を削って verify を弱めても機械マージに乗った。読む verify-* を逆に辿り、旧（master の verify＋本）と
# 新（PR の verify＋本）を同じ変異で比べる。本は製品に数えない（変異を当てない）
DATA_PREFIX = "scripts/maintenance/verifyData/"
REL_IMPORT_RE = re.compile(r"""(?:\bfrom|\bimport|\brequire)\s*\(?\s*(["'`])(\.{1,2}/[^"'`\n]+)\1""")
DEFAULTS: Json = {
    "max_mutants_per_verify": 40,  # 目安（根拠なし）。ここまで等間隔に間引く
    "run_timeout_sec": 120,  # 目安（根拠なし）。verify 1回の上限。超えたら落ちた扱い
    "direction_mutants": 10,  # 目安（根拠なし）。「決まりの変更」の向きを示すのに旧・新それぞれで試す変異の数（old_red）
    "sandbox": True,  # sandbox-exec（ネットワーク拒否・fs 書きは worktree のコピーと TMPDIR だけ）。False は試験用（守りが無い）
    "node_modules": "",  # 作業場所に node_modules が無いときの場所（lane の npm ci 後）。どちらも無ければ止める側
}

# 振る舞いを変える変異だけ（名前の付け替え・コメント・型の注記は作らない）
MUTATOR_JS = r"""
const path = require("path"), fs = require("fs");
const nm = process.argv[1], file = process.argv[2];
const { createRequire } = require("module");
const parser = createRequire(path.join(nm, "x.js"))("@babel/parser");
const src = fs.readFileSync(file, "utf8");
const ts = /\.tsx?$/.test(file);
let ast;
try {
  ast = parser.parse(src, { sourceType: "unambiguous", errorRecovery: false, plugins: ts ? ["typescript", "jsx"] : ["jsx"] });
} catch (e) { console.log(JSON.stringify({ error: String(e.message).slice(0, 200), mutants: [] })); process.exit(0); }
const CMP = { "===": "!==", "!==": "===", "==": "!=", "!=": "==", "<": ">=", ">=": "<", ">": "<=", "<=": ">", "&&": "||", "||": "&&" };
const STR_SKIP = new Set(["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration", "JSXAttribute", "ExpressionStatement", "TemplateElement"]);
const out = [];
function add(kind, n, start, end, repl) { out.push({ kind, line: n.loc.start.line, start, end, repl }); }
function walk(n, parent, key) {
  if (!n || typeof n.type !== "string") return;
  if (n.type === "ImportDeclaration" || n.type === "ExportAllDeclaration" || n.type.startsWith("TS")) return;
  if ((n.type === "BinaryExpression" || n.type === "LogicalExpression") && CMP[n.operator]) {
    add("op", n, n.left.end, n.right.start, ` ${CMP[n.operator]} `);
  } else if (n.type === "ReturnStatement" && n.argument && n.argument.type !== "NullLiteral") {
    add("return", n, n.argument.start, n.argument.end, "null");
  } else if (n.type === "NumericLiteral") {
    const isKey = parent && (parent.type === "ObjectProperty" || parent.type === "ObjectMethod" || parent.type === "ClassProperty") && key === "key" && !parent.computed;
    if (!isKey) add("num", n, n.start, n.end, String(n.value === 0 ? 1 : n.value + 1));
  } else if (n.type === "StringLiteral" && parent && n.value.length > 0 && !STR_SKIP.has(parent.type)
             && !(parent.type === "ObjectProperty" && key === "key" && !parent.computed)
             && !(parent.type === "CallExpression" && parent.callee.type === "Identifier" && parent.callee.name === "require")) {
    // 文字列リテラル（表示・比較・出力の値）を別の語に。import の指定・属性・ディレクティブ・require は除く
    add("str", n, n.start, n.end, JSON.stringify(n.value + "~"));
  } else if (n.type === "JSXText" && n.value.trim().length > 0) {
    add("jsxtext", n, n.start, n.end, src.slice(n.start, n.end).replace(/\S+/, (w) => w + "~"));
  } else if (n.type === "ExpressionStatement" && parent && (parent.type === "BlockStatement" || parent.type === "Program")
             && n.expression.type !== "StringLiteral" && n.expression.type !== "DirectiveLiteral") {
    add("stmt", n, n.start, n.end, ";");
  }
  for (const k of Object.keys(n)) {
    if (k === "loc" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, n, k)); else if (v && typeof v.type === "string") walk(v, n, k);
  }
}
walk(ast.program, null, "");
console.log(JSON.stringify({ error: null, mutants: out }));
"""

# 振る舞いの等価（HR34 #2511）: 注釈・位置と、console.* と process.stdout/stderr.write の引数に直に置いた文字列だけが違う2本は同じ木になる。
# 文字列として外すのは、引数そのものの StringLiteral・TemplateLiteral の quasis・それらと名前（x・a.b）だけを + でつないだ式の文字列だけ。
# 呼び出し・代入・関数等を含む引数は中の文字列も比べたまま（ops 審査 11/12 P0-1）。console を自前で定義する本文では使わない（P2-10）。案内の文でも定数に置いた物（hints の表等）は等価にしない（使い道を静的に言えない）
NORMALIZE_JS = r"""
const path = require("path"), fs = require("fs"), crypto = require("crypto");
const nm = process.argv[1], files = process.argv.slice(2);
const { createRequire } = require("module");
const parser = createRequire(path.join(nm, "x.js"))("@babel/parser");
const DROP = new Set(["start", "end", "loc", "range", "extra", "comments", "leadingComments", "trailingComments", "innerComments", "tokens"]);
function isMsgCall(n) {
  if (!n || n.type !== "CallExpression" || n.callee.type !== "MemberExpression" || n.callee.computed) return false;
  const c = n.callee;
  if (c.object.type === "Identifier" && c.object.name === "console") return true;
  return c.property.type === "Identifier" && c.property.name === "write" && c.object.type === "MemberExpression" && !c.object.computed
    && c.object.object.type === "Identifier" && c.object.object.name === "process" && ["stdout", "stderr"].includes(c.object.property.name);
}
const NAME = (e) => e.type === "Identifier" || (e.type === "MemberExpression" && !e.computed && NAME(e.object));
function msgArg(a) {
  if (a.type === "StringLiteral") return { type: "StringLiteral", value: "<msg>" };
  if (a.type === "TemplateLiteral" && a.expressions.every(NAME))
    return { type: "TemplateLiteral", quasis: a.quasis.map((q) => ({ type: "TemplateElement", value: "<msg>", tail: q.tail })), expressions: a.expressions.map((x) => norm(x)) };
  if (a.type === "BinaryExpression" && a.operator === "+") {
    const l = NAME(a.left) ? norm(a.left) : msgArg(a.left), r = NAME(a.right) ? norm(a.right) : msgArg(a.right);
    if (l && r) return { type: "BinaryExpression", operator: "+", left: l, right: r };
  }
  return null;
}
let SHADOW = false;
function norm(n) {
  if (Array.isArray(n)) return n.map((x) => norm(x));
  if (!n || typeof n !== "object") return n;
  const out = {};
  for (const k of Object.keys(n)) {
    if (DROP.has(k)) continue;
    out[k] = (k === "arguments" && !SHADOW && isMsgCall(n)) ? n[k].map((a) => msgArg(a) || norm(a)) : norm(n[k]);
  }
  return out;
}
console.log(JSON.stringify(files.map((f) => {
  try {
    const src = fs.readFileSync(f, "utf8");
    SHADOW = /\b(?:const|let|var|function|class)\s+(?:console|process)\b|\b(?:console|process)\s*=[^=]|globalThis\.(?:console|process)\b/.test(src);
    const ast = parser.parse(src, { sourceType: "unambiguous", errorRecovery: false, plugins: ["jsx"] });
    return crypto.createHash("sha256").update(JSON.stringify([SHADOW, norm(ast.program)])).digest("hex");
  } catch (e) { return null; }
})));
"""

# 確かめの形の数（「比べられない」に落とす前の見張りの糸。関門ではない: 条件を空にする書き換えは数に出ない。ops 審査 11/20 P1）。
# 減れば疑う物: throw 文・process.exit（0 以外）と process.exitCode の代入（0 以外）・.push( の呼び出し・assert 系の名前の呼び出し・リテラル（場面の表・fixture の量）。
# 増えれば疑う物: process.exit(0) と exitCode = 0（早抜け・上書き）・catch 節（握りつぶし）
UNITS_JS = r"""
const path = require("path"), fs = require("fs");
const nm = process.argv[1], files = process.argv.slice(2);
const { createRequire } = require("module");
const parser = createRequire(path.join(nm, "x.js"))("@babel/parser");
const out = files.map((f) => {
  try {
    const src = fs.readFileSync(f, "utf8");
    const ast = parser.parse(src, { sourceType: "unambiguous", errorRecovery: false, plugins: /\.tsx?$/.test(f) ? ["typescript", "jsx"] : ["jsx"] });
    return ast.program.body.flatMap((st) => {
      const d = (st.type === "ExportNamedDeclaration" || st.type === "ExportDefaultDeclaration") ? st.declaration : st;
      if (!d) return [];
      const names = d.type === "VariableDeclaration" ? d.declarations.filter((x) => x.id && x.id.type === "Identifier").map((x) => x.id.name)
        : (d.type === "FunctionDeclaration" || d.type === "ClassDeclaration") && d.id ? [d.id.name] : [];
      return names.length ? [{ names, start: st.loc.start.line, end: st.loc.end.line }] : [];
    });
  } catch (e) {
    return null;
  }
});
process.stdout.write(JSON.stringify(out));
"""

CHECKS_JS = r"""
const path = require("path"), fs = require("fs");
const nm = process.argv[1], files = process.argv.slice(2);
const { createRequire } = require("module");
const parser = createRequire(path.join(nm, "x.js"))("@babel/parser");
const ASSERT = /^(assert|expect|check|fail|ok|equal|notEqual|deepEqual|notDeepEqual|strictEqual|notStrictEqual|deepStrictEqual|notDeepStrictEqual|throws|rejects|doesNotThrow|doesNotReject|match|doesNotMatch|ifError)/;
const LIT = new Set(["StringLiteral", "NumericLiteral", "TemplateElement", "RegExpLiteral", "BooleanLiteral", "NullLiteral", "BigIntLiteral"]);
const zero = (a) => !a || (a.type === "NumericLiteral" && a.value === 0);
function count(src) {
  const ast = parser.parse(src, { sourceType: "unambiguous", errorRecovery: false, plugins: ["jsx"] });
  const c = { throw: 0, exit: 0, push: 0, assert: 0, lit: 0, exit0: 0, catch: 0 };
  (function walk(n) {
    if (!n || typeof n.type !== "string") return;
    if (n.type === "ImportDeclaration" || n.type === "ExportAllDeclaration") return;
    if (n.type === "ThrowStatement") c.throw++;
    else if (n.type === "CatchClause") c.catch++;
    else if (LIT.has(n.type)) c.lit++;
    else if (n.type === "CallExpression") {
      const cal = n.callee;
      const name = cal.type === "Identifier" ? cal.name : (cal.type === "MemberExpression" && !cal.computed && cal.property.type === "Identifier") ? cal.property.name : "";
      const root = cal.type === "MemberExpression" && cal.object.type === "Identifier" ? cal.object.name : "";
      if (root === "process" && name === "exit") { if (zero(n.arguments[0])) c.exit0++; else c.exit++; }
      else if (name === "push") c.push++;
      else if (ASSERT.test(name) || root === "assert") c.assert++;
    } else if (n.type === "AssignmentExpression" && n.left.type === "MemberExpression" && !n.left.computed && n.left.property.name === "exitCode") {
      if (zero(n.right)) c.exit0++; else c.exit++;
    }
    for (const k of Object.keys(n)) {
      if (k === "loc" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === "string") walk(v);
    }
  })(ast.program);
  return c;
}
console.log(JSON.stringify(files.map((f) => { try { return count(fs.readFileSync(f, "utf8")); } catch (e) { return null; } })));
"""
CHECK_DOWN = ("throw", "exit", "push", "assert", "lit")  # 旧より減れば赤
CHECK_UP = ("exit0", "catch")  # 旧より増えれば赤

WRITE_RE = re.compile(r"\b(?:writeFile|writeFileSync|appendFile|appendFileSync|mkdir|mkdirSync|mkdtemp|mkdtempSync|rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|"
                      r"rename|renameSync|copyFile|copyFileSync|cp|cpSync|createWriteStream|truncate|truncateSync|symlink|symlinkSync)\s*\(")
NET_RE = re.compile(r"""(?:["'`](?:node:)?(?:child_process|net|http|https|http2|dgram|dns|tls|worker_threads|cluster|vm)["'`])|\bfetch\s*\(|\bWebSocket\b|\bXMLHttpRequest\b|\bexecSync\b|\bspawnSync\b""")
FS_IMPORT_RE = re.compile(r"""["'`](?:node:)?fs(?:/promises)?["'`]""")
READ_RE = re.compile(r"\b(?:readFile|readFileSync|readdir|readdirSync|createReadStream|openSync|open|opendir|opendirSync|globSync|glob)\b")
LITERAL_RE = re.compile(r"""(["'`])((?:\\.|(?!\1)[^\\\n])*)\1""")
SRC_LIT_RE = re.compile(r"(?:^|[/\\])(?:src|api)(?:[/\\]|$)")
ALLOWED_WINDOW_RE = re.compile(r"\.css\b|locales")
CODE_LIT_RE = re.compile(r"^[A-Za-z0-9_@./~${}-]+\.(?:m?js|cjs|jsx|tsx?)$")  # パスの形だけ（空白・和文を含む案内の文の末尾の .js は数えない、HR34 #2511 ui-wording）
IMPORT_SPEC_RE = re.compile(r"""\b(?:from|import)\s*\(?\s*(["'`])[^"'`\n]*\1""")
COMMENT_RE = re.compile(r"/\*.*?\*/|(?<![:\"'`])//[^\n]*", re.S)


@dataclass
class Verdict:
    excused: FrozenSet[str]  # 人へ回さなくてよいパス
    human: List[str]  # 人へ回す理由（excused に入れなかったパスごと）
    record: Json = field(default_factory=dict)  # 台帳の finished 行へ残す
    incomparable: List[str] = field(default_factory=list)  # human のうち「比べられない（人が見る）」の文。赤ではないが excused でもない（hq は人行き、龍神の CI は警告）


def is_data_path(p: str) -> bool:
    """verifyData/ の下のファイル（どの深さ・拡張子も。.js 以外は import で辿れず人へ回る）"""
    return p.startswith(DATA_PREFIX) and len(p) > len(DATA_PREFIX)


def is_verify_path(p: str) -> bool:
    """拾う前（票の変えてよいファイル）に守りの当たりを外してよいパスの形。判定そのものは evaluate"""
    return bool(VERIFY_RE.fullmatch(p)) or p == REGISTRY or is_data_path(p)


def _rel_targets(rel: str, text: str) -> List[str]:
    """rel の本文の静的な相対 import（from・import・require の文字列）が指すパスの候補（拡張子の省略・index.js も）"""
    out: List[str] = []
    for m in REL_IMPORT_RE.finditer(text):
        t = posixpath.normpath(posixpath.join(posixpath.dirname(rel), m.group(2)))
        out += [t, t + ".js", t + "/index.js"]
    return out


def data_readers(repo: Path, changes: Mapping[str, str], master_text: Callable[[str], Optional[str]]) -> Dict[str, List[str]]:
    """変わった verifyData/ のファイルごとに、それを（verifyData/ の中を経て推移で）import する verify-*.js。旧（master）と新（作業場所）の本文の
    辺の和で逆に辿る（新で import をやめた verify も旧で読んでいれば拾う）。注釈の中の import も数える（多めに拾う側＝止める側）"""
    maint = repo / "scripts" / "maintenance"
    files = {_rel(f, repo) for f in maint.glob("verify-*.js")} | {_rel(f, repo) for f in (repo / DATA_PREFIX).rglob("*") if f.is_file()} if maint.is_dir() else set()
    files |= {p for p in changes if VERIFY_RE.fullmatch(p) or is_data_path(p)}
    rev: Dict[str, set] = {}
    for f in files:
        texts = [(repo / f).read_text(encoding="utf-8", errors="replace")] if (repo / f).is_file() else []
        if f in changes:  # 変わっていない物は master と同じ本文
            texts.append(master_text(f) or "")
        for t in texts:
            for tgt in _rel_targets(f, t):
                rev.setdefault(tgt, set()).add(f)
    out: Dict[str, List[str]] = {}
    for p in sorted(x for x in changes if is_data_path(x)):
        seen, stack, vs = {p}, [p], set()
        while stack:
            for r in rev.get(stack.pop(), ()):
                if r in seen:
                    continue
                seen.add(r)
                if VERIFY_RE.fullmatch(r):
                    vs.add(r)
                elif is_data_path(r):
                    stack.append(r)
        out[p] = sorted(vs)
    return out


# ① ---------------------------------------------------------------------------

def static_problems(text: str) -> List[str]:
    """新しい verify の本文の静的な確かめ（目安。難読化には負ける）。出た文が問題の理由"""
    body = COMMENT_RE.sub("", text)
    out: List[str] = []
    if NET_RE.search(body):
        out.append("child_process・ネットワーク等の語がある（新しい verify では不可）")
    if WRITE_RE.search(body):
        out.append("fs の書き・消す関数の呼び出しがある（新しい verify では不可）")
    if FS_IMPORT_RE.search(body) and READ_RE.search(body):
        no_import = IMPORT_SPEC_RE.sub("", body)  # import の指定は本文の読みではない
        code = [m.group(2) for m in LITERAL_RE.finditer(no_import) if CODE_LIT_RE.search(m.group(2))]
        if code:  # HR34 審査 P0: scripts/ も製品にしたので、import の指定でない .js 等のパスを fs と並べたら本文の読みとみなす
            out.append(f"コードのファイルの本文を fs で読んでいる疑い（{code[0][:60]}。import して振る舞いを試す）")
        for m in LITERAL_RE.finditer(no_import):
            if SRC_LIT_RE.search(m.group(2)) or m.group(2) in ("src", "api"):
                window = no_import[m.start(): m.end() + 240].split(";")[0]
                if not ALLOWED_WINDOW_RE.search(window):
                    out.append(f"src/・api/ の本文を fs で読んでいる疑い（{m.group(2)[:60]}。許すのは CSS の値・locales）")
                    break
    return out


def static_added_problems(old: str, new: str) -> List[str]:
    """今ある verify の変更（M）の新しい本文の静的な確かめ（P1-4）。旧にも同じ語があるだけなら（旧が spawnSync を使う等）理由にせず、
    新で語が増えた・新しく現れたときだけ理由に出す（ネットワーク・fs の書き・src の本文の読み）"""
    ob, nb = COMMENT_RE.sub("", old), COMMENT_RE.sub("", new)
    out: List[str] = []
    if len(NET_RE.findall(nb)) > len(NET_RE.findall(ob)):
        out.append("child_process・ネットワーク等の語が増えた（変更でも不可）")
    if len(WRITE_RE.findall(nb)) > len(WRITE_RE.findall(ob)):
        out.append("fs の書き・消す関数の呼び出しが増えた（変更でも不可）")
    new_src = [x for x in static_problems(new) if "fs で読んでいる" in x]
    if new_src and not [x for x in static_problems(old) if "fs で読んでいる" in x]:
        out += new_src
    return out


def _registry_rows(text: Optional[str]) -> Tuple[Optional[Dict[str, Json]], Optional[Json], str]:
    if text is None:
        return None, None, "registry が無い"
    try:
        d = json.loads(text)
        rows = d["entries"]
        by = {str(r["script"]): r for r in rows}
        if len(by) != len(rows):
            return None, None, "registry に同じ script の行が2つある"
        return by, {k: v for k, v in d.items() if k != "entries"}, ""
    except (ValueError, KeyError, TypeError) as e:
        return None, None, f"registry の JSON が読めない・形が違う（{type(e).__name__}）"


# registry の説明の欄（run-verify-registry.js は表示と「空でない」の確かめにだけ使う。11/12 龍神 origin/master で読んだ）。
# script・tier・command・args・timeoutSec・runner 等の動きの欄は今までどおり変えたら人（HR34 #2511 の guards の書き換え5件）
REGISTRY_DESC_KEYS = frozenset({"guards", "note", "reason"})
REGISTRY_DESC_TOP = frozenset({"$comment"})


def _strip(d: Mapping[str, object], keys: FrozenSet[str]) -> Dict[str, object]:
    return {k: v for k, v in d.items() if k not in keys}


def registry_diff(old_text: Optional[str], new_text: Optional[str]) -> Tuple[List[str], List[str], List[str]]:
    """(足した script, 消した script, 理由=許さない変更)。既存の行の動きの欄の変更・registry の他の欄の変更は理由に出す。
    説明の欄（REGISTRY_DESC_KEYS・$comment）の書き換えは理由にしない。ただし guards を空にする・manual の reason を空にするのは理由に出す"""
    old, old_top, e1 = _registry_rows(old_text)
    new, new_top, e2 = _registry_rows(new_text)
    if old is None or new is None or old_top is None or new_top is None:
        return [], [], [e1 or e2]
    why: List[str] = []
    if _strip(old_top, REGISTRY_DESC_TOP) != _strip(new_top, REGISTRY_DESC_TOP):
        why.append("registry の entries 以外の欄が変わっている")
    changed = sorted(k for k in old if k in new and _strip(old[k], REGISTRY_DESC_KEYS) != _strip(new[k], REGISTRY_DESC_KEYS))  # type: ignore[arg-type]
    emptied = sorted(k for k in old if k in new and new[k] != old[k] and (not str(new[k].get("guards") or "").strip()  # type: ignore[union-attr]
                                                                     or (new[k].get("tier") == "manual" and not str(new[k].get("reason") or "").strip())))  # type: ignore[union-attr]
    if emptied:
        why.append("説明の欄（guards・manual の reason）を空にした: " + "・".join(emptied[:5]))
    if changed:
        why.append("既存の行が変わっている: " + "・".join(changed[:5]))
    return sorted(set(new) - set(old)), sorted(set(old) - set(new)), why


# ② ---------------------------------------------------------------------------

def default_run(argv: Sequence[str], cwd: Path, env: Mapping[str, str], timeout: int) -> int:
    try:
        return subprocess.run(list(argv), cwd=cwd, env=dict(env), capture_output=True, text=True, timeout=timeout).returncode
    except subprocess.TimeoutExpired:
        return 124


Run = Callable[[Sequence[str], Path, Mapping[str, str], int], int]


def _rel(p: Path, root: Path) -> str:
    return p.resolve().relative_to(root.resolve()).as_posix()


SANDBOX_EXEC = "/usr/bin/sandbox-exec"


SECRET_DIRS = (".ssh", ".config", ".aws", ".gnupg", ".claude", ".codex", ".docker", ".kube", "Library/Keychains", "Library/Application Support", "Library/Cookies",
               ".terraform.d", ".supabase", "Library/Preferences")
SECRET_FILES = (".netrc", ".npmrc", ".git-credentials", ".gitconfig", ".zsh_history", ".bash_history", ".claude.json",
                ".bashrc", ".bash_profile", ".zshrc", ".zprofile", ".profile")  # シェルの設定は export した鍵を持ちうる（11/18 ops 審査 P1）
KEYCHAIN_MACH = ("com.apple.SecurityServer", "com.apple.securityd.xpc", "com.apple.secd", "com.apple.security.agent")


def _sb_quote(p: object) -> str:
    return str(p).replace("\\", "\\\\").replace('"', '\\"')


def sandbox_profile(writable: Iterable[Path], home_read_allow: Optional[Iterable[Path]] = None, exec_only: Optional[Iterable[Path]] = None,
                    home: Optional[Path] = None) -> str:
    """Seatbelt のプロファイル。ネットワーク拒否・fs の書きは writable の下と /dev/null 等だけ。
    既定（home_read_allow・exec_only が None）は読み・プロセスの起動を許す（default allow。verify の Runner は git・node の子を使う）。
    鍵の場所（SECRET_DIRS・SECRET_FILES・ホームの下の .env*）と Keychain の口（KEYCHAIN_MACH）は既定の形でも拒む（11/18 HR66、Runner も PR の本を回す）。
    home_read_allow を渡すと（HR66 段2 P1-5、write_match の worker）: ホームの下の読みを全部拒み、writable と home_read_allow の下だけ許す。
      その後ろで鍵の場所を名指しで拒む（許した場所と重なっても鍵は読めない）。
      Keychain は securityd 経由でも読めるので mach の口（KEYCHAIN_MACH）も拒む（11/18 実測: どちらか片方でも security find-generic-password が失敗）。
    exec_only を渡すと、その実パスの本以外の process-exec を拒む（子の sh・git・security・curl を起こせない）。
    同じ操作の名で書く（file-read-data の拒否は file-read* の許可では戻らない、11/18 実測）。パスは実パス（macOS の /var は /private/var）で渡すこと"""
    writable = list(writable)
    subs = "\n".join(f'  (subpath "{_sb_quote(Path(w).resolve())}")' for w in writable)
    out = ("(version 1)\n(allow default)\n(deny network*)\n(deny file-write*)\n"
           f"(allow file-write*\n{subs}\n  (literal \"/dev/null\") (literal \"/dev/dtracehelper\") (literal \"/dev/tty\") (regex #\"^/dev/fd/\"))\n")
    h = (home or Path.home()).resolve()
    if home_read_allow is not None:
        allow = "\n".join(f'  (subpath "{_sb_quote(Path(a).resolve())}")' for a in [*writable, *home_read_allow])
        out += f'(deny file-read-data (subpath "{_sb_quote(h)}"))\n(allow file-read-data\n{allow})\n'
    # 鍵の場所と Keychain の口の拒否はどちらの形にも効かせる（既定の形＝verify の Runner も PR の本を回す。11/18 HR66）。許しの後ろに置いて勝たせる
    secret = "\n".join([f'  (subpath "{_sb_quote(h / d)}")' for d in SECRET_DIRS] + [f'  (literal "{_sb_quote(h / f)}")' for f in SECRET_FILES]
                       + [f'  (regex #"^{re.escape(str(h))}/(.*/)?\\.env[^/]*$")'])
    out += f"(deny file-read-data\n{secret})\n(deny file-read*\n{secret})\n"
    out += "(deny mach-lookup " + " ".join(f'(global-name "{n}")' for n in KEYCHAIN_MACH) + ")\n"
    if exec_only is not None:
        out += "(deny process-exec*)\n(allow process-exec*\n" + "\n".join(f'  (literal "{_sb_quote(Path(e).resolve())}")' for e in exec_only) + ")\n"
    return out


def native_arch_prefix() -> List[str]:
    """Rosetta の python（x86_64）から node を起動すると universal の node が x64 で動き、vite の rollup の native（darwin-arm64 だけ入っている）を読めず落ちる
    （11/9 実測: Cannot find module @rollup/rollup-darwin-x64）。arm64 の機械では arch -arm64 で本来の arch に戻す"""
    import platform
    if platform.machine() != "x86_64" or not os.path.exists("/usr/bin/arch"):
        return []
    r = subprocess.run(["/usr/sbin/sysctl", "-n", "hw.optional.arm64"], capture_output=True, text=True)
    return ["/usr/bin/arch", "-arm64"] if r.stdout.strip() == "1" else []


def sandbox_available() -> bool:
    return os.path.isfile(SANDBOX_EXEC) and os.access(SANDBOX_EXEC, os.X_OK)


def _git(cwd: Path, *args: str, stdin: Optional[bytes] = None) -> bytes:
    r = subprocess.run(["git", *args], cwd=cwd, input=stdin, capture_output=True)
    if r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args[:3])} が失敗（{r.stderr.decode('utf-8', 'replace').strip()[:150]}）")
    return r.stdout


def seed_git_index(src: Path, dst: Path, rels: Sequence[str]) -> None:
    """コピー dst に git の索引を持たせる（HR34）。git ls-files・git diff を使う旧の verify（例 verify-pr-lane.js）がコピーの中で動くように。
    git clone --shared と同じ形: 空の .git（hooks の雛形なし）＋ src の objects への alternates（読むだけ。新しい object は dst の中に書く）
    ＋索引はコピーしたファイルの一覧（src の索引と同じ一覧）。src の .git には何も書かない。
    HEAD は置かない（unborn）。変異を当てる・戻すたびに Runner.sync で索引を写しに合わせ、「git diff が汚れたら落ちる」で全変異を落とす verify を作れなくする（HR34 審査 P0）"""
    objects = _git(src, "rev-parse", "--path-format=absolute", "--git-path", "objects").decode("utf-8").strip()
    _git(dst, "init", "-q", "--template=")
    alt = dst / ".git" / "objects" / "info"
    alt.mkdir(parents=True, exist_ok=True)
    (alt / "alternates").write_text(objects + "\n", encoding="utf-8")
    if rels:
        _git(dst, "update-index", "--add", "-z", "--stdin", stdin="\0".join(rels).encode("utf-8") + b"\0")


def copy_worktree(src: Path, dst: Path) -> None:
    """作業場所 src のコピーを dst に作る（.git・node_modules は除く。git の作業場所は追跡しているファイルだけ、そうでなければ全部）。
    git の作業場所なら、コピーにも同じ一覧の索引を持たせる（seed_git_index、HR34）。
    変異・verify の書きはこのコピーの中だけに閉じる（本物の作業場所＝push する物を触らない）"""
    dst.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["git", "ls-files", "-z"], cwd=src, capture_output=True) if (src / ".git").exists() else None
    if r is not None and r.returncode == 0:
        copied: List[str] = []
        for rel in filter(None, r.stdout.decode("utf-8").split("\0")):
            f = src / rel
            if f.is_file() or f.is_symlink():
                (dst / rel).parent.mkdir(parents=True, exist_ok=True)
                if f.is_symlink():
                    os.symlink(os.readlink(f), dst / rel)
                else:
                    shutil.copy2(f, dst / rel)
                copied.append(rel)
        seed_git_index(src, dst, copied)
        return
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns(".git", "node_modules"), symlinks=True, dirs_exist_ok=True)


# 時刻の区切りの確かめ（dev-friction §4）。壁の時計が正時・日付の変わり目をまたぐと落ちる verify（#3424: 毎時0〜10分に落ちた）を、新しい verify の追加のときに捕まえる。
# 区切り: (周期 ms, 位相 ms)。区切り = 周期の倍数 + 位相（UTC）。hour = 毎正時、jst_day = JST の 0 時（UTC 15:00）。Date.now・new Date() は進み続ける
# （区切りの 2 秒前から実の速さで進むので、遅い verify は途中で区切りをまたぐ）。PGlite の now() も差し替えた Date に従う（11/25 実測）。
# 従わない物: performance.now・process.hrtime・子の node 以外の時計（SQL の外の別プロセス等）。これは JS の Date だけの確かめで、捕まえられない型は残る
CLOCK_BOUNDARIES: Dict[str, Tuple[int, int]] = {"hour": (3600000, 0), "jst_day": (86400000, 15 * 3600000)}
CLOCK_LABELS = {"hour": "正時（HH:59:58 から）", "jst_day": "JST の日付の変わり目（UTC 14:59:58 から）"}
CLOCK_LEAD_MS = 2000
# 正時の確かめは JST の日付の変わり目（UTC 15:00）と重なる正時を飛ばす。23時台（JST）に回すと次の正時が日付の変わり目にもなり、
# 日付だけに依る verify が「正時」でも落ちて、どちらの区切りか見分けられなかった（試験が 23 時台にだけ落ちた、2026-11-27）
CLOCK_AVOID: Dict[str, str] = {"hour": "jst_day"}
CLOCK_SHIFT_JS = """'use strict';
const R = Date, real = R.now.bind(R);
const period = Number(process.env.GUARD_CLOCK_PERIOD_MS), phase = Number(process.env.GUARD_CLOCK_PHASE_MS), lead = Number(process.env.GUARD_CLOCK_LEAD_MS);
const t0 = real();
let boundary = Math.ceil((t0 - phase) / period) * period + phase;
const avoidPeriod = Number(process.env.GUARD_CLOCK_AVOID_PERIOD_MS || 0), avoidPhase = Number(process.env.GUARD_CLOCK_AVOID_PHASE_MS || 0);
if (avoidPeriod > 0 && (boundary - avoidPhase) % avoidPeriod === 0) boundary += period;
const offset = boundary - lead - t0;
const now = () => real() + offset;
class FakeDate extends R {
  constructor(...a) { if (a.length) super(...a); else super(now()); }
  static now() { return now(); }
}
Object.defineProperty(FakeDate, 'name', { value: 'Date' });
globalThis.Date = FakeDate;
"""


class Runner:
    """作業場所 src のコピー（self.repo。一時の場所の中）で verify を回す。node_modules は symlink を張る。終わりに全部消す。
    verify は sandbox-exec の中（ネットワーク拒否・書きはコピーと TMPDIR だけ）で動く"""

    def __init__(self, src: Path, nm: Path, cfg: Json, run: Run, populate: Optional[Callable[[Path], None]] = None):
        """populate を渡すと、src を写す代わりにその関数が写しの中身を置く（base の実の木。_base_tree）"""
        if cfg.get("sandbox") and not sandbox_available():
            raise RuntimeError(f"{SANDBOX_EXEC} が無い（macOS 以外か、削除された）。サンドボックス無しでは verify を回さない")
        self.nm, self.cfg, self.run = nm.resolve(), cfg, run
        self.scratch = Path(tempfile.mkdtemp(prefix="verify-guard-")).resolve()
        try:
            self.repo = self.scratch / "work"
            if populate is not None:
                self.repo.mkdir(parents=True)
                populate(self.repo)
            else:
                copy_worktree(src.resolve(), self.repo)
            self.git = (self.repo / ".git").is_dir()
            self.tmp = self.scratch / "tmp"
            self.tmp.mkdir()
            self.profile = self.scratch / "sandbox.sb"
            self.profile.write_text(sandbox_profile([self.scratch]), encoding="utf-8")  # 書きは scratch の下（コピーと TMPDIR）だけ
            link = self.repo / "node_modules"
            if not link.exists() and not link.is_symlink():
                os.symlink(self.nm, link)
        except BaseException:
            shutil.rmtree(self.scratch, ignore_errors=True)
            raise

    def __enter__(self) -> "Runner":
        return self

    def __exit__(self, *a: object) -> None:
        shutil.rmtree(self.scratch, ignore_errors=True)

    def write(self, rel: str, data: bytes) -> None:
        """写しの製品のファイルを書き（変異を当てる・戻す）、写しに .git があれば索引もその中身に合わせる（git diff は常に空のまま）"""
        (self.repo / rel).write_bytes(data)
        if self.git:
            _git(self.repo, "update-index", "--add", "--", rel)

    def put(self, rel: str, data: bytes) -> None:
        """写しにファイルを置く（無ければ親も作る）。索引も合わせる（データの注入用）"""
        p = self.repo / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        if self.git:
            _git(self.repo, "update-index", "--add", "--", rel)

    def drop(self, rel: str) -> None:
        (self.repo / rel).unlink(missing_ok=True)
        if self.git:
            _git(self.repo, "update-index", "--force-remove", "--", rel)

    def passes(self, script: Path, clock: Optional[str] = None) -> bool:
        """script（コピーの中）を回して 0 で終われば True。timeout・起動できないは落ちた扱い。
        clock（CLOCK_BOUNDARIES のキー）を渡すと、その区切りの CLOCK_LEAD_MS 前から進む時計で回す（--require で Date を差し替える。子の node にも NODE_OPTIONS で届く）"""
        argv = [*native_arch_prefix(), "node", str(script)]
        if self.cfg.get("sandbox"):
            argv = [SANDBOX_EXEC, "-f", str(self.profile), *argv]
        env = {"PATH": os.environ.get("PATH", ""), "CI": "1", "TMPDIR": str(self.tmp), "HOME": str(self.tmp), "NO_COLOR": "1",
               "GIT_CEILING_DIRECTORIES": str(self.scratch.parent)}  # 写しの上（一時の場所の外）の .git を拾わない
        if clock is not None:
            preload = self.scratch / "clock-shift.cjs"
            preload.write_text(CLOCK_SHIFT_JS, encoding="utf-8")
            env["NODE_OPTIONS"] = f"--require {preload}"
            env["GUARD_CLOCK_PERIOD_MS"] = str(CLOCK_BOUNDARIES[clock][0])
            env["GUARD_CLOCK_PHASE_MS"] = str(CLOCK_BOUNDARIES[clock][1])
            env["GUARD_CLOCK_LEAD_MS"] = str(CLOCK_LEAD_MS)
            if clock in CLOCK_AVOID:
                env["GUARD_CLOCK_AVOID_PERIOD_MS"] = str(CLOCK_BOUNDARIES[CLOCK_AVOID[clock]][0])
                env["GUARD_CLOCK_AVOID_PHASE_MS"] = str(CLOCK_BOUNDARIES[CLOCK_AVOID[clock]][1])
        return self.run(argv, self.repo, env, int(self.cfg["run_timeout_sec"])) == 0  # type: ignore[call-overload]


def clock_failed(rn: "Runner", script_rel_path: str) -> List[str]:
    """新しい verify を CLOCK_BOUNDARIES の区切りごとに回し、落ちた区切りの名を返す（全部通れば空）"""
    return [k for k in CLOCK_BOUNDARIES if not rn.passes(rn.repo / script_rel_path, clock=k)]


PRODUCT_ROOTS = ("src/", "api/", "scripts/")  # scripts/ は HR34（scripts/ の判定の script を試す verify）。verify 自身・他の verify は製品に数えない
# 試しの道具（製品でなく、変異を落としても製品を見た証にならない）。龍神の origin/master の scripts/lib で verify が import する物（11/10 調べ）
TEST_HELPERS = frozenset({"scripts/lib/renderJsx.js", "scripts/lib/renderWithFreshPage.js", "scripts/lib/fakeSupabaseClient.js", "scripts/lib/isDirectRun.js",
                          "scripts/maintenance/dataLayerSource.js"})  # verify がデータ層の本文を読む読み先（1406・1409 で字の変異が等価の見逃しになった）


def product_files(repo: Path, script_rel: str, texts: Iterable[str], extra: Optional[Mapping[str, Sequence[str]]] = None) -> List[str]:
    """verify が import・読む src/・api/・scripts/ の物（文字列の中の相対パス・src/…・api/…・scripts/… が指す .js/.mjs/.cjs/.jsx/.ts。
    直の参照だけで、推移は見ない）。scripts/maintenance/verify-*.js・旧の写し（*.__old__.js）・試しの道具（TEST_HELPERS・__fixtures__）は除く。
    verifyData/ の本は製品に数えず、その本文（作業場所の版と extra の {本: [旧の本文]}）が指す物を同じ規則で拾う（本の中は推移で辿る）"""
    pending = [(script_rel, t) for t in texts] + [(r, t) for r, ts in (extra or {}).items() for t in ts]
    seen_data = set(extra or {})
    found: List[str] = []
    while pending:
        rel0, t = pending.pop(0)
        base = (repo / rel0).parent
        for m in LITERAL_RE.finditer(t):
            s = m.group(2)
            if not re.search(r"\.(?:m?js|cjs|jsx|tsx?)$", s):
                continue
            cand = (base / s) if s.startswith(".") else (repo / s)
            try:
                rel = _rel(cand, repo)
            except ValueError:
                continue
            if is_data_path(rel):
                if rel not in seen_data and (repo / rel).is_file():
                    seen_data.add(rel)
                    pending.append((rel, (repo / rel).read_text(encoding="utf-8", errors="replace")))
                continue
            if VERIFY_RE.fullmatch(rel) or rel.endswith(".__old__.js") or rel == script_rel or rel in TEST_HELPERS or "/__fixtures__/" in rel:
                continue
            if rel.startswith(PRODUCT_ROOTS) and (repo / rel).is_file() and rel not in found:
                found.append(rel)
    return sorted(found)


def make_mutants(repo: Path, nm: Path, rel: str) -> Tuple[List[Json], str]:
    """(変異の並び, 作れなかった理由)。変異は {file, kind, line, start, end, repl}。解析できない物は理由に"""
    try:
        r = subprocess.run([*native_arch_prefix(), "node", "--permission", f"--allow-fs-read={repo.resolve()}", f"--allow-fs-read={nm.resolve()}", "-e", MUTATOR_JS,
                            str(nm.resolve()), str((repo / rel).resolve())], capture_output=True, text=True, timeout=60)
        d = json.loads(r.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError) as e:
        return [], f"{rel}: 変異の生成に失敗（{type(e).__name__}）"
    if d.get("error"):
        return [], f"{rel}: @babel/parser が解析できない（{d['error']}）"
    return [{**m, "file": rel} for m in d["mutants"]], ""


def same_ast(nm: Path, old_text: str, new_text: str) -> bool:
    """注釈・位置・console 等の案内の文だけの違いなら True（NORMALIZE_JS）。解析できない・node が回らないは False（比べる側へ回す）"""
    d = Path(tempfile.mkdtemp(prefix="verify-guard-ast-")).resolve()
    try:
        (d / "old.js").write_text(old_text, encoding="utf-8")
        (d / "new.js").write_text(new_text, encoding="utf-8")
        r = subprocess.run([*native_arch_prefix(), "node", "--permission", f"--allow-fs-read={d}", f"--allow-fs-read={nm.resolve()}", "-e", NORMALIZE_JS,
                            str(nm.resolve()), str(d / "old.js"), str(d / "new.js")], capture_output=True, text=True, timeout=60)
        a, b = json.loads(r.stdout)
        return bool(a) and a == b
    except (subprocess.TimeoutExpired, ValueError, OSError):
        return False
    finally:
        shutil.rmtree(d, ignore_errors=True)


def pick(mutants: List[Json], limit: int) -> List[Json]:
    """上限まで等間隔に間引く（同じ入力で同じ選び）"""
    if len(mutants) <= limit:
        return mutants
    return [mutants[i * len(mutants) // limit] for i in range(limit)]


def mkey(m: Json) -> str:
    return f"{m['file']}:{m['line']}:{m['kind']}:{m['start']}:{m['repl']}"


def apply_mutant(src: bytes, m: Json) -> bytes:
    """@babel/parser の start・end は JS の文字列の添字（UTF-16 の単位。BMP の外の字は2つに数える）。Python の文字で切ると絵文字の後ろで
    狙いと違う所が変わる（11/20 龍神 #2974: && でなく名前の途中が切れた）。UTF-16 に直して切り、UTF-8 に戻す"""
    u = src.decode("utf-8").encode("utf-16-le")
    a, b = 2 * int(m["start"]), 2 * int(m["end"])  # type: ignore[call-overload]
    return (u[:a] + str(m["repl"]).encode("utf-16-le") + u[b:]).decode("utf-16-le").encode("utf-8")


Swap = Mapping[str, Tuple[Optional[bytes], Optional[bytes]]]  # verifyData/ の変わった本: (master の中身, PR の中身)。None は無い


def _set_data(runner: Runner, swap: Swap, old: bool) -> None:
    for rel, pair in swap.items():
        b = pair[0] if old else pair[1]
        runner.put(rel, b) if b is not None else runner.drop(rel)


def _set_tree(runner: Runner, oth: Swap, old: bool) -> None:
    """PR が変えた本文を base の版（old）か PR の版へ。消す物を先に、置く物を後に（ファイルとディレクトリの入れ替えでも、消した後の空のディレクトリを片付けて置ける）。
    空でないディレクトリの所へは置けず OSError（呼ぶ側が「戻せない」にする）"""
    want = {rel: (pair[0] if old else pair[1]) for rel, pair in oth.items()}
    for rel in sorted(r for r, b in want.items() if b is None):
        if not (runner.repo / rel).is_dir():
            runner.drop(rel)
    for rel in sorted(r for r, b in want.items() if b is not None):
        f = runner.repo / rel
        if f.is_dir() and not f.is_symlink():
            f.rmdir()
        runner.put(rel, want[rel])  # type: ignore[arg-type]


Others = Callable[[], Tuple[Swap, Sequence[str]]]  # (PR が変えた守り以外のファイルの (base の中身, PR の中身), 戻せない物)
# ② の結果の型（rec["outcome"]）。通すのは ok だけ。弱めの赤（weakened＝旧が落とす変異を新が落とさない）と、旧の verify が PR の木で通らない赤を分ける
OUT_OK, OUT_WEAKENED, OUT_SPLIT, OUT_RULE, OUT_OLD_RED, OUT_NEW_RED = "ok", "weakened", "split", "rule_change", "old_red_on_base", "new_red"
# 11/20: incomparable＝比べられない（人が見る。赤でない別の結果）・static_fewer＝比べられないうえ確かめの形の数が減った（赤）・flaky_new＝新が同じ変異を落としたり落とさなかったり（赤）
OUT_INCOMPARABLE, OUT_FEWER, OUT_FLAKY = "incomparable", "static_fewer", "flaky_new"
# 11/25 オーナー yes（A2、コードの健全さの点検）: rule_change のうち、旧が落とす変異が1つ以上あり、新が落とす数が旧以上で、
# 確かめの形の数（static_fewer）も弱い側へ動いていない物。excused には入れず、incomparable と同じく龍神の CI では警告（赤でない）
OUT_RULE_KEPT = "rule_change_kept"
# 11/27 オーナー yes（#3565 の道）: split のうち、PR で名前ごと消した最上位の宣言（関数・class・変数）の中の変異を除くと、base の本文で旧の verify が落とす変異を新も全部落とす物
# （死んだコードとその試験を一緒に消す片付け）。分けても「弱め」になり行き場が無かった。龍神の CI では警告
OUT_DELETED_OK = "deleted_code"
WARN_OUTCOMES = (OUT_INCOMPARABLE, OUT_RULE_KEPT, OUT_DELETED_OK)  # 龍神の CI で赤にせず警告にする型
INCOMPARABLE_HEAD = "【比べられない（人が見る）】"
BaseRunner = Callable[[], Optional["Runner"]]  # base の実の木（merge-base）の Runner。作れなければ None（「比べられない」と言わず今どおり赤）


def check_counts(nm: Path, texts: Sequence[str]) -> Optional[Dict[str, int]]:
    """本文の並びの確かめの形の数の和（CHECKS_JS）。1本でも解析できない・node が回らないは None（数えられない＝止める側）"""
    d = Path(tempfile.mkdtemp(prefix="verify-guard-chk-")).resolve()
    try:
        files = []
        for i, t in enumerate(texts):
            (d / f"{i}.js").write_text(t, encoding="utf-8")
            files.append(str(d / f"{i}.js"))
        r = subprocess.run([*native_arch_prefix(), "node", "--permission", f"--allow-fs-read={d}", f"--allow-fs-read={nm.resolve()}", "-e", CHECKS_JS,
                            str(nm.resolve()), *files], capture_output=True, text=True, timeout=60)
        out = json.loads(r.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError):
        return None
    finally:
        shutil.rmtree(d, ignore_errors=True)
    if not isinstance(out, list) or len(out) != len(texts) or any(not isinstance(c, dict) for c in out):
        return None
    return {k: sum(int(c.get(k) or 0) for c in out) for k in (*CHECK_DOWN, *CHECK_UP)}


def _data_closure(repo: Path, script_rel: str, text: str, swap: Swap, old: bool) -> List[str]:
    """verify の本文から静的な相対 import で辿れる verifyData/ の本（推移）。old は master の版（swap の旧。変わっていない本は作業場所の版）で辿る"""
    seen: List[str] = []
    stack = [(script_rel, text)]
    while stack:
        rel0, t = stack.pop()
        for tgt in _rel_targets(rel0, t):
            if not is_data_path(tgt) or tgt in seen:
                continue
            b = (swap[tgt][0] if old else swap[tgt][1]) if tgt in swap else ((repo / tgt).read_bytes() if (repo / tgt).is_file() else None)
            if b is None:
                continue
            seen.append(tgt)
            stack.append((tgt, b.decode("utf-8", "replace")))
    return seen


def static_fewer(runner: Runner, script_rel: str, old_text: str, new_text: str, swap: Swap, rec: Json) -> str:
    """旧と新の確かめの形の数を比べ、弱めの疑いがあれば理由（無ければ空）。数えるのは verify 自身と、旧か新が辿る verifyData/ のうち PR が変えた本だけ
    （変えていない大きな本を import に足して数を水増しできないように。ops 審査 11/20 P1）"""
    repo = runner.repo
    datas = sorted({d for d in [*_data_closure(repo, script_rel, old_text, swap, True), *_data_closure(repo, script_rel, new_text, swap, False)] if d in swap})
    olds = [old_text] + [swap[d][0].decode("utf-8", "replace") for d in datas if swap[d][0] is not None]  # type: ignore[union-attr]
    news = [new_text] + [swap[d][1].decode("utf-8", "replace") for d in datas if swap[d][1] is not None]  # type: ignore[union-attr]
    co, cn = check_counts(runner.nm, olds), check_counts(runner.nm, news)
    rec["static_counts"] = {"old": co, "new": cn, "data": datas}
    if co is None or cn is None:
        return "確かめの形の数を数えられない（旧か新の本文を @babel/parser で読めない）"
    bad = [f"{k} {co[k]}→{cn[k]}" for k in CHECK_DOWN if cn[k] < co[k]] + [f"{k} {co[k]}→{cn[k]}" for k in CHECK_UP if cn[k] > co[k]]
    return ("確かめの形の数が旧より弱い側へ動いた（" + "・".join(bad) + "。throw・exit・push・assert 系・リテラル lit は減ると、exit0・catch は増えると疑う）") if bad else ""


def incomparable(runner: Runner, base: Optional[BaseRunner], script_rel: str, old_text: str, new_text: str, cfg: Json, swap: Swap, rec: Json,
                 kind: str) -> Tuple[Optional[bool], str]:
    """「比べられない（人が見る）」に当たるか。kind は PR の木での止まり方: no_product（製品の import が無い）・old_red（変異なしで旧が通らない）・no_kill（旧が変異を1つも落とさない）。
    返す: (True, 文)＝比べられない / (False, 文)＝赤（確かめの形の数が弱い側へ動いた等） / (None, "")＝当たらない（呼ぶ側が今どおりの赤にする）。
    当たるかは base の実の木（PR が動かせない）だけで決める（ops 審査 11/20 P0-1・P0-2: PR の木の製品の水増し・型の変更で狙って落とせないように）:
      old_red → base の木で旧が変異なしで2回とも通らない（1回の揺れ・時間切れで落とさない）
      no_product・no_kill → base の木で、旧の本文が指す製品が無い、または旧が変異（上限まで）を1つも落とさない
    そのうえで新の verify が PR の木で変異なしで通ること（old_red は環境で回せないので見ない）と、確かめの形の数（static_fewer）を見る"""
    b = base() if base else None
    if b is None:
        return None, ""
    b_script = b.repo / script_rel
    if not b_script.is_file() or b_script.read_text(encoding="utf-8", errors="replace") != old_text:
        return None, ""  # base の木の verify が旧の本文と違う（呼ぶ側の base_ref と master_text が合っていない）
    brec: Json = {"kind": kind}
    rec["base"] = brec
    if kind == "old_red":
        if b.passes(b_script) or b.passes(b_script):
            return None, ""
        why = "base の木でも旧の verify が変異なしで通らない（鍵・ref・ネット等が要り、判定の場所で回せない verify）"
    else:
        prods = product_files(b.repo, script_rel, [old_text])
        ms: List[Json] = []
        for p in prods:
            ms += make_mutants(b.repo, b.nm, p)[0]
        chosen = pick(ms, int(cfg["max_mutants_per_verify"]))  # type: ignore[call-overload]
        brec.update(products=prods, mutants_used=len(chosen))
        if chosen:
            if not b.passes(b_script):
                return None, ""
            for m in chosen:
                if _kills(b, [m], lambda: b.passes(b_script)):
                    brec["killed_old"] = 1
                    return None, ""  # base では旧が変異を落とす＝比べられる verify。PR の木で比べられないのは PR の側の形なので赤のまま
            brec["killed_old"] = 0
        why = ("製品（src/・api/・scripts/）を import せず変異を作れない verify" if not prods else
               f"base の木でも旧の verify が製品の変異 {len(chosen)} 件を1つも落とさない")
        if kind == "no_product" and not runner.passes(runner.repo / script_rel):
            return False, f"{script_rel}: 変異なしで新の verify が通らない"
    fewer = static_fewer(runner, script_rel, old_text, new_text, swap, rec)
    if fewer:
        rec["outcome"] = OUT_FEWER
        return False, f"{script_rel}: 【弱めの疑い】{why}ので変異では比べられず、{fewer}"
    rec["outcome"] = OUT_INCOMPARABLE
    return True, (f"{script_rel}: {INCOMPARABLE_HEAD}{why}。弱めの証拠は無い（確かめの形の数は減っていない）が、弱めていない証明でもない。"
                  "機械では通さず、人が差分を見る")


def _kills(runner: Runner, mutants: Sequence[Json], passes: Callable[[], bool]) -> int:
    n = 0
    for m in mutants:
        rel = str(m["file"])
        orig = (runner.repo / rel).read_bytes()
        try:
            runner.write(rel, apply_mutant(orig, m))
            n += 0 if passes() else 1
        finally:
            runner.write(rel, orig)
    return n


def _units(nm: Path, texts: Sequence[str], suffix: str = ".js") -> Optional[List[Optional[List[Json]]]]:
    """本文ごとの最上位の名前つきの宣言 [{names, start, end}]（UNITS_JS）。解析できない本文は None、node が回らないは全体が None"""
    d = Path(tempfile.mkdtemp(prefix="verify-guard-units-")).resolve()
    try:
        files = []
        for i, t in enumerate(texts):
            (d / f"{i}{suffix}").write_text(t, encoding="utf-8")
            files.append(str(d / f"{i}{suffix}"))
        r = subprocess.run([*native_arch_prefix(), "node", "--permission", f"--allow-fs-read={d}", f"--allow-fs-read={nm.resolve()}", "-e", UNITS_JS,
                            str(nm.resolve()), *files], capture_output=True, text=True, timeout=60)
        out = json.loads(r.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError):
        return None
    finally:
        shutil.rmtree(d, ignore_errors=True)
    return out if isinstance(out, list) and len(out) == len(texts) else None


def added_names(nm: Path, old: Optional[bytes], new: Optional[bytes], suffix: str = ".js") -> Optional[frozenset]:
    """PR（new）で新しく出た最上位の宣言の名前（base の old に無い物）。new が None は空。解析できないは None"""
    if new is None:
        return frozenset()
    texts = [new.decode("utf-8", "replace")] + ([] if old is None else [old.decode("utf-8", "replace")])
    us = _units(nm, texts, suffix)
    if us is None or any(u is None for u in us):
        return None
    had = set() if old is None else {n for u in us[1] for n in u["names"]}  # type: ignore[index, union-attr]
    return frozenset(n for u in us[0] for n in u["names"] if n not in had)  # type: ignore[union-attr]


def rewritten_names(nm: Path, old: Optional[bytes], new: Optional[bytes], suffix: str = ".js") -> List[str]:
    """名前が両方にあり、宣言の字が変わった最上位の宣言の名前（記録だけ。解析できないは空）"""
    if old is None or new is None:
        return []
    o, n = old.decode("utf-8", "replace"), new.decode("utf-8", "replace")
    us = _units(nm, [o, n], suffix)
    if us is None or any(u is None for u in us):
        return []
    body = lambda text, u: "\n".join(text.splitlines()[int(u["start"]) - 1:int(u["end"])])  # noqa: E731
    was = {nm_: body(o, u) for u in us[0] for nm_ in u["names"]}  # type: ignore[union-attr]
    return sorted({nm_ for u in us[1] for nm_ in u["names"] if nm_ in was and was[nm_] != body(n, u)})  # type: ignore[union-attr]


def deleted_lines(nm: Path, old: Optional[bytes], new: Optional[bytes], suffix: str = ".js") -> Optional[frozenset]:
    """base の本文（old）の行のうち、PR（new）で名前ごと無くなった最上位の宣言（関数・class・変数）の行の番号（1 始まり）。
    名前が PR に残る宣言は書き換えても入れない（書き換えて試験を弱める道を塞ぐ）。new が None（ファイルを消した）は全部の宣言。
    old が None・宣言が無いは空。解析できないは None（呼ぶ側がこの見分けに当てない）"""
    if old is None:
        return frozenset()
    texts = [old.decode("utf-8", "replace")] + ([] if new is None else [new.decode("utf-8", "replace")])
    us = _units(nm, texts, suffix)
    if us is None or any(u is None for u in us):
        return None
    kept = set() if new is None else {n for u in us[1] for n in u["names"]}  # type: ignore[index, union-attr]
    return frozenset(n for u in us[0] if not set(u["names"]) & kept for n in range(int(u["start"]), int(u["end"]) + 1))  # type: ignore[union-attr]


DELETED_CODE_BUDGET_SEC = 600  # 目安（根拠なし）。job の上限 30 分（guard-weakening.yml）に、split の verify が2〜3本でも収まるように
MOVE_MIN_CHARS = 25  # 目安（根拠なし）。短い行（"}"・"return x;" 等）は消した行と足した行に偶然そろうので移したと見なさない


def moved_lines(oth: Swap, dels: Mapping[str, frozenset]) -> List[str]:
    """消した行のうち、PR が足した・書き換えた行（どのファイルでも）に字のまま出る物（前後の空白を除き MOVE_MIN_CHARS 字以上）"""
    added = set()
    for o, n in oth.values():
        if n is None:
            continue
        a = (o or b"").decode("utf-8", "replace").splitlines()
        b = n.decode("utf-8", "replace").splitlines()
        for tag, _, _, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
            if tag in ("insert", "replace"):
                added.update(x.strip() for x in b[j1:j2])
    out = []
    for r, ns in dels.items():
        lines = (oth[r][0] or b"").decode("utf-8", "replace").splitlines()
        out += [lines[i - 1].strip() for i in sorted(ns) if len(lines[i - 1].strip()) >= MOVE_MIN_CHARS and lines[i - 1].strip() in added]
    return out


def deleted_code_missed(runner: Runner, script_rel: str, old_text: str, new_path: Path, cfg: Json, swap: Swap, oth: Swap,
                        old_on_base: Callable[[], bool], rec: Json) -> Optional[List[str]]:
    """本文を base へ戻した木で、PR で名前ごと消した最上位の宣言の中の変異を除き、旧の verify が落とす変異を新の verify が落とさない物の並び。
    消した宣言が1つも無い・解析できないときは None（この見分けに当たらない）。取りこぼしは回し直して同じときだけ数える"""
    t0 = time.monotonic()
    got = {r: deleted_lines(runner.nm, o, n, Path(r).suffix) for r, (o, n) in oth.items() if re.search(r"\.(?:m?js|cjs|jsx|tsx?)$", r)}
    if any(v is None for v in got.values()):
        return None  # 解析できない本文がある。消した関数を決められないのでこの見分けに当てない（今どおり split）
    dels: Dict[str, frozenset] = {r: v for r, v in got.items() if v}
    if not dels:
        return None
    js = [(r, o, n) for r, (o, n) in oth.items() if re.search(r"\.(?:m?js|cjs|jsx|tsx?)$", r)]
    news = [added_names(runner.nm, o, n, Path(r).suffix) for r, o, n in js]
    if any(x is None or x for x in news) or any(o is None and n is not None for _, o, n in js):
        # 新しい最上位の名前・新しいファイルを足した（名前を変えて書き直す・移す）。足した物は base の木に無く変異で見られないので当てない
        rec["deleted_code"] = {"added": sorted({n for x in news if x for n in x})[:5]}
        return ["新しい最上位の名前・ファイルを足した"]
    moved = moved_lines(oth, dels)
    if moved:  # 消した行が足した行に字のまま出る＝移した。移した先は base の木に無く変異で見られないので、この見分けに当てない
        rec["deleted_code"] = {"moved": moved[:3]}
        return ["移した（" + moved[0][:60] + "）"]
    repo = runner.repo
    prods = product_files(repo, script_rel, [old_text], {r: [o.decode("utf-8", "replace")] for r, (o, _) in swap.items() if o is not None})
    rewritten = sorted({x for r, o, n in js if r in prods for x in rewritten_names(runner.nm, o, n, Path(r).suffix)})
    if rewritten:
        # この verify の製品の中で名前の残る宣言を書き換えた。消した物の中身を呼び出し元へ書き戻す等で、書き換えた本体は base の木に無く変異で見られない
        rec["deleted_code"] = {"rewritten": rewritten[:5]}
        return ["製品の宣言を書き換えた（" + "・".join(rewritten[:3]) + "）"]
    ms: List[Json] = []
    for p in prods:
        ms += [m for m in make_mutants(repo, runner.nm, p)[0] if int(m["line"]) not in dels.get(p, frozenset())]  # type: ignore[call-overload]
    chosen = pick(ms, int(cfg["max_mutants_per_verify"]))  # type: ignore[call-overload]
    budget = float(cfg.get("deleted_code_budget_sec", DELETED_CODE_BUDGET_SEC))  # type: ignore[arg-type]
    killed, missed, flaky = 0, [], []
    for m in chosen:
        if time.monotonic() - t0 > budget:
            rec["deleted_code"] = {"timed_out_sec": round(time.monotonic() - t0)}
            return [f"時間の予算 {budget:.0f} 秒を越えた"]
        rel = str(m["file"])
        orig = (repo / rel).read_bytes()
        try:
            runner.write(rel, apply_mutant(orig, m))
            if old_on_base():
                continue  # 旧が落とさない変異は比べない
            if not runner.passes(new_path):
                killed += 1
                continue
            if old_on_base():
                continue  # 旧の1回目の落ちは揺れ。旧が落とす変異に数えない（本線の flaky_old と同じ）
            killed += 1
            (missed if runner.passes(new_path) else flaky).append(mkey(m))  # 新が落としたり落とさなかったりは揺れ。緑にしない（本線の flaky_new と同じ）
        finally:
            runner.write(rel, orig)
    rec["deleted_code"] = {"deleted_lines": sum(len(v) for v in dels.values()), "mutants_used": len(chosen), "killed_old": killed, "missed": missed,
                           "flaky_new": flaky, "sec": round(time.monotonic() - t0)}
    if flaky:
        return missed + flaky
    if killed == 0:  # 残るコードを旧が1つも確かめていない。取りこぼしが無いのは空の通過なので通さない
        return ["旧の verify が残るコードの変異を1つも落とさない"]
    return missed


def old_red(runner: Runner, script_rel: str, old_path: Path, old_text: str, new_exists: bool, cfg: Json, swap: Swap,
            others: Optional[Others], chosen: Sequence[Json], rec: Json) -> str:
    """変異なしで旧の verify が PR の木で通らないときの見分け（11/19 オーナー yes、龍神 #2900・#2901）。excused にはしない（止める側）。理由と次の手を返し rec["outcome"] に型を残す。
    例外として rule_change_kept（11/25 A2）と deleted_code（11/27、死んだコードの片付け）は WARN_OUTCOMES で、龍神の CI では警告（ADR-0112）。
    PR が変えた守り以外のファイル（others＝対象の本文）だけを base の版へ戻した木で、旧と新を変異なしで回す:
      旧が通らない → old_red_on_base（base でも旧が通らない・環境の違い。比べられない）
      旧も新も通る → split（新の verify は base の本文でも通る＝verify の変更だけを前段の PR に出せ、そこで旧と新を変異で比べられる）
      旧は通り新は通らない → rule_change（新の verify は PR の本文でだけ通る＝決まりを変えたか、守りと本文を分けられない変更。人が見る）
    「旧だけを戻した木で回す」だけでは見分けにならない（戻せば base と同じで、旧はいつも通る）ので、分けられるかは新の verify を base の本文で回して決める。
    rule_change の向きは数だけ: 旧（base の本文）と新（PR の本文）がそれぞれ落とす変異の数（木ごとに変異の集合が違い、弱めていない根拠にはならない）。
    split は弱めの判定をしていない（空にした新の verify も split になる）。前段の PR の変異検査が決める"""
    repo, new_path = runner.repo, runner.repo / script_rel
    if new_exists and not runner.passes(new_path):
        rec["outcome"] = OUT_NEW_RED
        return f"{script_rel}: 変異なしで旧の verify も新の verify も通らない（PR の木で verify が赤。先に新の verify を通す）"
    oth, unrev = others() if others else ({}, [])
    oth = dict(oth)
    rec["reverted"] = len(oth)
    modes = {r: (repo / r).stat().st_mode for r in oth if (repo / r).is_file()}  # put は新しく作ると 0644。戻した後に実行ビットを合わせる

    def old_on_base() -> bool:
        _set_data(runner, swap, True)
        try:
            return runner.passes(old_path)
        finally:
            _set_data(runner, swap, False)
    k_old = n_old = 0
    old_ok = new_ok = False
    del_missed: Optional[List[str]] = None
    err = ""
    try:
        try:
            _set_tree(runner, oth, True)  # 対象の本文を base の版へ
        except (OSError, RuntimeError) as e:  # ファイルとディレクトリの入れ替え等で戻せない。型を消さず「比べられない」で止める
            err = f"{type(e).__name__}: {str(e)[:100]}"
        if not err:
            old_ok = bool(oth) and old_on_base()
            new_ok = old_ok and new_exists and runner.passes(new_path)
            if new_ok and not unrev:
                del_missed = deleted_code_missed(runner, script_rel, old_text, new_path, cfg, swap, oth, old_on_base, rec)
            if old_ok and not new_ok and new_exists:
                ms: List[Json] = []
                for p in product_files(repo, script_rel, [old_text], {r: [o.decode("utf-8", "replace")] for r, (o, _) in swap.items() if o is not None}):
                    ms += make_mutants(repo, runner.nm, p)[0]
                base_ms = pick(ms, int(cfg["direction_mutants"]))  # type: ignore[call-overload]
                n_old, k_old = len(base_ms), _kills(runner, base_ms, old_on_base)
    finally:
        _set_tree(runner, oth, False)
        for r, m in modes.items():
            if (repo / r).is_file():
                os.chmod(repo / r, m)
    if err or (old_ok and unrev):  # 戻せない物があると、戻した木は前段の PR の木と同じでない。分けよ・決まりの変更と言わない
        rec["outcome"] = OUT_OLD_RED
        return (f"{script_rel}: 【比べられない】変異なしで旧の verify が PR の木で通らず、PR が変えた本文を base の版へ戻せないので見分けられない"
                f"（{err or '字で読めない・symlink: ' + '・'.join(list(unrev)[:3])}）。人が見る")
    if not old_ok:
        rec["outcome"] = OUT_OLD_RED
        return (f"{script_rel}: 【比べられない】変異なしで旧の verify が通らない（PR が変えた本文 {len(oth)} 件を base の版へ戻しても通らない。"
                "base で旧の verify が通るか・他の verify や registry の変更・作業場所の node_modules を確かめる）")
    if new_ok and del_missed == []:
        rec["outcome"] = OUT_DELETED_OK
        d = rec["deleted_code"]
        return (f"{script_rel}: 【消したコードの片付け: 警告】PR で名前ごと消した関数等の {d['deleted_lines']} 行の変異を除くと、base の本文で旧の verify が落とす変異 "
                f"{d['killed_old']}/{d['mutants_used']} を新の verify も全部落とす（死んだコードとその試験を一緒に消した形。この verify の製品で名前の残る宣言は書き換えていない）。"
                "消した物がほかで使われていないかは build と他の verify が見る前提で、人も見る")
    if new_ok:
        rec["outcome"] = OUT_SPLIT
        return (f"{script_rel}: 【分けよ】守り（verify・verifyData/）と、それが見る本文を同じ PR で動かしたので比べられない。弱めかは未判定（この赤は手で通さない）。"
                f"verify・verifyData/ の変更だけを前段の PR へ（新の verify は base の本文でも通るので、前段の変異検査で旧と新を比べて決まる。本文 {len(oth)} 件はその後の PR で）")
    if not new_exists:
        rec["outcome"] = OUT_RULE
        return (f"{script_rel}: 【決まりの変更: 人が見る】向き: 守りが無くなる。verify の削除と、それが見る本文の変更が同じ PR（旧の verify は base の本文でだけ通る）")
    new_ms = pick(list(chosen), int(cfg["direction_mutants"]))  # type: ignore[call-overload]
    k_new = _kills(runner, new_ms, lambda: runner.passes(new_path))
    rec.update(outcome=OUT_RULE, direction={"old_killed": k_old, "old_tried": n_old, "new_killed": k_new, "new_tried": len(new_ms)})
    trend = (f"落とす変異の数 旧 {k_old}/{n_old}（base の本文）→ 新 {k_new}/{len(new_ms)}（PR の本文）" if k_old and len(new_ms) else "出せない（旧が落とす変異を作れない）")
    if k_old and new_ms and k_new >= k_old:
        fewer = static_fewer(runner, script_rel, old_text, new_path.read_text(encoding="utf-8"), swap, rec)
        if not fewer:
            rec["outcome"] = OUT_RULE_KEPT
            return (f"{script_rel}: 【決まりの変更: 警告】{trend}で減らず、確かめの形の数も弱い側へ動いていない。弱めていない証明ではない（木ごとに変異が違う）ので、"
                    "差分の中の verify の変わり方を人が見る（旧の verify は base の本文でだけ、新の verify は PR の本文でだけ通る）")
        trend += f"。{fewer}"
    return (f"{script_rel}: 【決まりの変更: 人が見る】向き: {trend}。数だけの目安で、弱めていない根拠ではない（木ごとに変異が違う）。"
            "旧の verify は base の本文でだけ、新の verify は PR の本文でだけ通る（決まりそのものを変えたか、守りと本文を分けられない変更。前段の PR には分けられない）")


def mutation_gate(runner: Runner, script_rel: str, old_text: str, new_exists: bool, cfg: Json, swap: Optional[Swap] = None,
                  others: Optional[Others] = None, base: Optional[BaseRunner] = None) -> Tuple[bool, str, Json]:
    """1本の今ある verify の ②。(通ったか, 通らない理由, 台帳の記録)。swap があれば、旧の verify は verifyData/ の本も master の版にして回す。
    others は PR が変えた守り以外のファイルの (base の中身, PR の中身) と、戻せない物の並びを返す関数。旧が PR の木で通らないときの見分け（old_red）にだけ使う"""
    repo = runner.repo
    swap = swap or {}
    new_path = repo / script_rel
    new_text = new_path.read_text(encoding="utf-8") if new_exists else ""
    old_path = new_path.with_name(new_path.stem + ".__old__.js")
    rec: Json = {"script": script_rel, "deleted": not new_exists}
    if swap:
        rec["data_swapped"] = sorted(swap)
    prods = product_files(repo, script_rel, [old_text, new_text], {r: [o.decode("utf-8", "replace")] for r, (o, _) in swap.items() if o is not None})
    rec["products"] = prods
    def inc(kind: str) -> Tuple[Optional[bool], str]:  # 削除は「比べられない」にしない（守りが無くなる。今どおり赤）
        return incomparable(runner, base, script_rel, old_text, new_text, cfg, swap, rec, kind) if new_exists else (None, "")
    if not prods:
        hit, msg = inc("no_product")
        return False, (msg if hit is not None else f"{script_rel}: 製品のファイル（src/・api/・scripts/ の import・読み先）が見つからず変異を作れない"), rec
    mutants: List[Json] = []
    for p in prods:
        ms, why = make_mutants(repo, runner.nm, p)
        if why:
            rec["skipped_product"] = why
        mutants += ms
    chosen = pick(mutants, int(cfg["max_mutants_per_verify"]))  # type: ignore[call-overload]
    rec.update(mutants_total=len(mutants), mutants_used=len(chosen))
    if not chosen:
        return False, f"{script_rel}: 振る舞いを変える変異が作れない（{rec.get('skipped_product', '候補なし')}）", rec
    old_path.parent.mkdir(parents=True, exist_ok=True)
    old_path.write_text(old_text, encoding="utf-8")

    def old_passes() -> bool:
        if not swap:
            return runner.passes(old_path)
        _set_data(runner, swap, True)
        try:
            return runner.passes(old_path)
        finally:
            _set_data(runner, swap, False)
    try:
        if not old_passes():
            hit, msg = inc("old_red")
            if hit is not None:
                return False, msg, rec
            return False, old_red(runner, script_rel, old_path, old_text, new_exists, cfg, swap, others, chosen, rec), rec
        if new_exists and not runner.passes(new_path):
            return False, f"{script_rel}: 変異なしで新の verify が通らない", rec
        killed_old: List[str] = []
        missed: List[str] = []
        flaky_old: List[str] = []
        flaky_new: List[str] = []
        for m in chosen:
            rel = str(m["file"])
            orig = (repo / rel).read_bytes()
            try:
                runner.write(rel, apply_mutant(orig, m))
                if old_passes():
                    continue  # 旧が落とさない変異は比べない
                if new_exists and not runner.passes(new_path):
                    killed_old.append(mkey(m))
                    continue
                if not new_exists:
                    killed_old.append(mkey(m))
                    missed.append(mkey(m))
                    continue
                # 取りこぼしの候補。1回の落ち（乱数・負荷・時間切れ）を弱めに数えないよう、変異を当てたまま旧・新を1回ずつ回し直す（11/20 龍神 #2973・#2974・#3068）
                if old_passes():
                    flaky_old.append(mkey(m))  # 旧の1回目の落ちは揺れ。旧が落とす変異に数えない
                    continue
                killed_old.append(mkey(m))
                if runner.passes(new_path):
                    missed.append(mkey(m))
                else:
                    flaky_new.append(mkey(m))  # 新は落としたり落とさなかったり。弱めとは言わないが緑にもしない（ops 審査 11/20 P0-3）
            finally:
                runner.write(rel, orig)
    finally:
        old_path.unlink(missing_ok=True)
    rec.update(killed_old=len(killed_old), missed=missed)
    if flaky_old:
        rec["flaky_old"] = flaky_old
    if flaky_new:
        rec["flaky_new"] = flaky_new
    if not killed_old:  # 旧が1つも変異を落とさない＝比べる物が無い（旧が弱い・削除も同じ）。⊆ が空で自明に成り立つのを通さない（P0-2）
        hit, msg = inc("no_kill")
        if hit is not None:
            return False, msg, rec
        thin = "。base の木では旧が変異を落とすので、PR の木の標本が薄まった疑い（新の verify が足した製品の import・製品の側の変更）" if (rec.get("base") or {}).get("killed_old") else ""  # type: ignore[union-attr]
        return False, (f"{script_rel}: 旧の verify が変異 {len(chosen)} 件を1つも落とさず、新と比べられない（{'削除' if not new_exists else '変更'}は人が見る）{thin}"), rec
    if missed:
        rec["outcome"] = OUT_WEAKENED
        return False, f"{script_rel}: 【弱め】旧の verify が落とす変異 {len(missed)}/{len(killed_old)} を新の verify が落とさない（回し直しても同じ。{missed[0]}）", rec
    if flaky_new:
        rec["outcome"] = OUT_FLAKY
        return False, (f"{script_rel}: 【揺れる verify】旧の verify が2回とも落とす変異 {len(flaky_new)}/{len(killed_old)} を、新の verify が落としたり落とさなかったりする（{flaky_new[0]}）。"
                       "弱めとは言えないが通さない。乱数・時刻に依らない固定の入力の確かめを足して決定的にする"), rec
    rec["outcome"] = OUT_OK
    return True, "", rec


def _product_gate(runner: Runner, script_rel: str, cfg: Json) -> Tuple[bool, str, Json]:
    """新しい verify の「常に緑」の拒否（製品のコードの変異）。製品のファイル（新の verify が import・読む src/・api/・scripts/）ごとに機械の変異を作り、
    変異の作れる製品のファイルのどれにも、新の verify が落とす変異が1つ以上あることを求める（HR34。前は全体で1つ落とせば通した）。
    1つでも何も落とさない製品のファイルがあれば通さない（import しただけで見ていない物・試しの道具だけ落とす verify を止める）。
    変異が作れない・製品のファイルが見つからないときも通さない（止める側）。変異は上限を製品のファイルの数で割って等間隔に選び、1つ落とせばそのファイルは次へ。
    返す: (通ったか, 通らない理由, 台帳の記録)。基準（変異なし）で通ることは呼ぶ前に確かめてある"""
    repo = runner.repo
    path = repo / script_rel
    rec: Json = {"script": script_rel}
    prods = product_files(repo, script_rel, [path.read_text(encoding="utf-8")])
    rec["products"] = prods
    if not prods:
        return False, f"{script_rel}: 製品のファイル（src/・api/・scripts/ の import・読み先）が見つからず、何も落とさない verify か確かめられない", rec
    by_prod: Dict[str, List[Json]] = {}
    for p in prods:
        ms, why = make_mutants(repo, runner.nm, p)
        if why:
            rec["skipped_product"] = why
        if ms:
            by_prod[p] = ms
    limit = int(cfg["max_mutants_per_verify"])  # type: ignore[call-overload]
    if len(by_prod) > limit:
        return False, f"{script_rel}: 変異の作れる製品のファイル {len(by_prod)} が上限 {limit} を越え、ファイルごとに確かめられない", rec
    quota = limit // max(1, len(by_prod))
    chosen = {p: pick(ms, quota) for p, ms in by_prod.items()}
    per: Dict[str, int] = {}
    rec.update(mutants_total=sum(len(m) for m in by_prod.values()), mutants_used=sum(len(m) for m in chosen.values()), killed_new=0, killed_by_product=per)
    if not chosen:
        return False, f"{script_rel}: 振る舞いを変える変異が作れず、何も落とさない verify か確かめられない（{rec.get('skipped_product', '候補なし')}）", rec
    for p, ms in chosen.items():
        per[p] = 0
        for m in ms:
            rel = str(m["file"])
            orig = (repo / rel).read_bytes()
            try:
                runner.write(rel, apply_mutant(orig, m))
                killed = not runner.passes(path)
            finally:
                runner.write(rel, orig)
            if killed:
                per[p] = 1  # このファイルは1つ落とせば足りる。次のファイルへ
                break
    rec["killed_new"] = sum(per.values())
    blind = [p for p, k in per.items() if not k]
    if blind:
        return False, (f"{script_rel}: 製品のファイル {len(blind)}/{len(per)} で機械の変異を1つも落とさない（{'・'.join(blind[:3])}。"
                       "常に緑・見ていない製品のファイルがある verify は通さない）"), rec
    return True, "", rec


# データを見る verify の注入（ops 審査 11/12 verify_guard のデータ変異。A=新しい追加だけ、P0-1）------------------------------
# 注入の種類・場所・名前は全てこの表と関数が決める（PR の側の registry・fixture・コメントからは受け取らない、P1-1）。
# verify の文字列・正規表現から取るのは「禁じる形の候補」だけ。デコイ（身代わりの語だけ禁じる）は止められず、落とした語を record に残して人・監査役が拾う（P1-2）
EXTRACT_JS = r"""
const path = require("path"), fs = require("fs");
const nm = process.argv[1], file = process.argv[2];
const { createRequire } = require("module");
const parser = createRequire(path.join(nm, "x.js"))("@babel/parser");
let ast;
try { ast = parser.parse(fs.readFileSync(file, "utf8"), { sourceType: "unambiguous", errorRecovery: false, plugins: ["jsx"] }); }
catch (e) { console.log(JSON.stringify({ error: String(e.message).slice(0, 200), strings: [], regexes: [] })); process.exit(0); }
const strings = [], regexes = [];
function walk(n) {
  if (!n || typeof n.type !== "string") return;
  if (n.type === "StringLiteral") strings.push(n.value);
  else if (n.type === "TemplateElement") strings.push(n.value.cooked == null ? n.value.raw : n.value.cooked);
  else if (n.type === "RegExpLiteral") regexes.push({ pattern: n.pattern, flags: n.flags });
  for (const k of Object.keys(n)) {
    if (k === "loc" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === "string") walk(v);
  }
}
walk(ast.program);
console.log(JSON.stringify({ error: null, strings, regexes }));
"""
PATHLIKE_RE = re.compile(r"^[A-Za-z0-9_.@-]+(?:/[A-Za-z0-9_.@-]+)*$")
DATA_SKIP_DIRS = ("node_modules", ".git")
DOCS_BAD_NAME = "Probe_X.MD"  # kebab-case でない名前（道具が決める）
MAX_ENTRIES = 400


def extract_literals(repo: Path, nm: Path, rel: str) -> Tuple[List[str], List[Json], str]:
    """(文字列リテラルの並び, 正規表現リテラルの並び, 失敗の理由)。コメントは含まない"""
    try:
        r = subprocess.run([*native_arch_prefix(), "node", "--permission", f"--allow-fs-read={repo.resolve()}", f"--allow-fs-read={nm.resolve()}", "-e", EXTRACT_JS,
                            str(nm.resolve()), str((repo / rel).resolve())], capture_output=True, text=True, timeout=60)
        d = json.loads(r.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError) as e:
        return [], [], f"{rel}: 文字列の抽出に失敗（{type(e).__name__}）"
    if d.get("error"):
        return [], [], f"{rel}: @babel/parser が解析できない（{d['error']}）"
    seen: List[str] = []
    for x in d["strings"]:
        if x not in seen:
            seen.append(x)
    return seen, d["regexes"], ""


def _regex_samples(pattern: str, flags: str, limit: int = 6) -> List[str]:
    """正規表現に当たる文字列の例（sre_parse で木を歩く。JS 特有の書き方は黙って捨てる）。出した例は re.search で当たるものだけ"""
    try:
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            try:
                import re._parser as sp  # type: ignore[import-not-found]  # 3.11+
            except ImportError:
                import sre_parse as sp  # type: ignore[no-redef]
        tree = sp.parse(pattern)
    except Exception:  # noqa: BLE001  JS だけの構文・読めない型は捨てる
        return []

    def cat(c: object) -> str:
        n = str(c)
        return " " if "SPACE" in n and "NOT" not in n else ("1" if "DIGIT" in n and "NOT" not in n else "a")

    def gen(items: object) -> List[str]:
        outs = [""]
        for op, av in items:  # type: ignore[attr-defined]
            n = str(op)
            if n == "LITERAL":
                opts = [chr(av)]
            elif n == "ANY":
                opts = ["a"]
            elif n == "IN":
                first = [x for x in av if str(x[0]) != "NEGATE"]
                if not first or any(str(x[0]) == "NEGATE" for x in av):
                    opts = ["~"]
                else:
                    k, v = first[0]
                    opts = [chr(v)] if str(k) == "LITERAL" else [chr(v[0])] if str(k) == "RANGE" else [cat(v)]
            elif n == "CATEGORY":
                opts = [cat(av)]
            elif n == "BRANCH":
                opts = [o for br in av[1] for o in gen(br)][:limit]
            elif n == "SUBPATTERN":
                opts = gen(av[-1])
            elif n in ("MAX_REPEAT", "MIN_REPEAT"):
                inner = gen(av[2])
                opts = [(i * av[0]) for i in inner] if av[0] else [""]
            elif n in ("AT", "ASSERT", "ASSERT_NOT"):
                opts = [""]
            else:
                return []
            outs = [a + b for a in outs for b in opts][:limit]
            if not outs:
                return []
        return outs

    fl = (re.I if "i" in flags else 0)
    ok: List[str] = []
    for smp in gen(tree):
        try:
            if smp and re.search(pattern, smp, fl) and smp not in ok:
                ok.append(smp)
        except re.error:
            return []
    return ok


def _word_ok(s: str) -> bool:
    return 1 <= len(s) <= 60 and "\n" not in s and not re.match(r"^(?:node:|\.{1,2}/)", s) and s not in ("utf8", "utf-8")


def data_targets(repo: Path, strings: Sequence[str]) -> Dict[str, object]:
    """verify の文字列が指すデータの場所（固定の表。見つからない種類は入れない）。
    dirs: 文字列を path.join の引数と見て、根から実在のディレクトリを辿って着いた所（同じ並びの文字列でつなぐ）。
    json: locales の下の最初の .json（無ければ文字列が指す実在の .json）。css: 文字列が .css を含むとき（拡張子だけの字 ".css" は除く）、dirs の下（無ければ指された）最初の .css。
    docs: dirs のうち docs の下の物。root: 根にある名前と同じ文字列が3つ以上（根の一覧を持つ verify）"""
    cur = repo
    seen: List[Path] = []
    files: List[Path] = []
    root_names = {c.name for c in repo.iterdir()} - set(DATA_SKIP_DIRS)
    for s in strings:
        if not PATHLIKE_RE.match(s) or len(s) > 100:
            continue
        for tok in s.split("/"):
            if tok in ("", ".", ".."):
                continue
            if tok in DATA_SKIP_DIRS:
                continue
            if (cur / tok).is_dir():
                cur = cur / tok
                seen.append(cur)
            elif (repo / tok).is_dir() and cur != repo:
                cur = repo / tok
                seen.append(cur)
            elif (cur / tok).is_file():
                files.append(cur / tok)
            elif (repo / tok).is_file():
                files.append(repo / tok)
    # 先頭が実在の根の下の物から始まる（cur が根のとき最初の tok は repo/tok が見える）
    dirs = sorted({_rel(d, repo) for d in seen})
    maximal = [d for d in dirs if not any(o != d and o.startswith(d + "/") for o in dirs)]
    t: Dict[str, object] = {"dirs": dirs}
    root_hits = sorted({s for s in strings if s in root_names})
    root_kind = len(root_hits) >= 3
    json_dirs = [d for d in maximal if "locales" in d.split("/")]
    json_files: List[str] = []
    for d in json_dirs:
        json_files += sorted(_rel(f, repo) for f in (repo / d).rglob("*.json") if not any(x in f.parts for x in DATA_SKIP_DIRS))
    if not json_files and any(x.endswith(".json") for x in strings):
        json_files = sorted(_rel(f, repo) for f in files if f.suffix == ".json" and (not root_kind or f.parent != repo))
    if json_files:
        t["json"] = json_files[0]
    # 拡張子だけの字（esbuild の loader の鍵 `".css": "empty"` 等。css の import を空にする設定で、css をデータとして読まない）は数えない。
    # 数えると、関係の無い最初の .css に注入して「落ちない」と赤にしていた（2026-11-25 #3392・推移の線 2/3 の2回）
    if any(".css" in x and x.strip() not in (".css", "*.css") for x in strings):
        css_files = [_rel(f, repo) for f in files if f.suffix == ".css"]
        for d in maximal:
            css_files += sorted(_rel(f, repo) for f in (repo / d).rglob("*.css") if not any(x in f.parts for x in DATA_SKIP_DIRS))
        if css_files:
            t["css"] = css_files[0]
    docs = [d for d in dirs if d == "docs" or d.startswith("docs/")]
    if docs:
        t["docs"] = docs
    if root_kind:
        t["root"] = root_hits
    return t if len(t) > 1 else {}  # 種類が1つも無ければ空（dirs だけでは注入先にならない）


def _insert_json(text: str, entries: Sequence[Tuple[str, str]]) -> Tuple[Optional[str], str]:
    """JSON のオブジェクトの末尾に鍵と値を足す。(新しい本文, 失敗の理由)。足したあとも有効な JSON であることを確かめる（P1-3）"""
    try:
        d = json.loads(text)
    except ValueError:
        return None, "注入先の JSON が元から読めない"
    if not isinstance(d, dict):
        return None, "注入先の JSON がオブジェクトでない"
    body = text.rstrip()
    if not body.endswith("}"):
        return None, "注入先の JSON の終わりが } でない"
    pairs = ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}" for k, v in entries)
    new = body[:-1].rstrip() + ("," if d else "") + " " + pairs + "\n}\n"
    try:
        nd = json.loads(new)
    except ValueError:
        return None, "注入のあとの JSON が壊れた"
    if not all(k in nd for k, _ in entries):
        return None, "注入した鍵が（重複等で）残らない"
    return new, ""


def _leaf_paths(d: object, prefix: str = "") -> Dict[str, Tuple[str, ...]]:
    """JSON の中の文字列の値を、ドット区切りの鍵 → 鍵の並びで返す"""
    out: Dict[str, Tuple[str, ...]] = {}
    if isinstance(d, dict):
        for k, v in d.items():
            name = f"{prefix}{k}"
            if isinstance(v, str):
                out[name] = (k,)
            else:
                out.update({n: (k,) + p for n, p in _leaf_paths(v, name + ".").items()})
    return out


def _replaced_json(text: str, paths: Sequence[Tuple[str, ...]], value: str) -> bytes:
    """paths の値だけを value に差し替えた JSON"""
    d = json.loads(text)
    for path in paths:
        cur = d
        for k in path[:-1]:
            cur = cur[k]
        cur[path[-1]] = value
    return (json.dumps(d, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def _css_rule(i: int, h: str, word: str) -> Optional[str]:
    """1行の規則。語が { } 改行・コメントの記号を含むとき: 語自体が1行の釣り合った規則ならそのまま、でなければ捨てる（P1-3）"""
    w = word.strip()
    if "\n" in w or "*/" in w or "/*" in w:
        return None
    if "{" in w or "}" in w:
        return w if re.fullmatch(r"[^{}]*\{[^{}]*\}", w) else None
    return f".zz-probe-{h}-{i}{{--p:{w}}}"


@contextlib.contextmanager
def _injected(rn: "Runner", files: Mapping[str, bytes]):  # type: ignore[no-untyped-def]
    saved = {rel: ((rn.repo / rel).read_bytes() if (rn.repo / rel).is_file() else None) for rel in files}
    try:
        for rel, data in files.items():
            rn.put(rel, data)
        yield
    finally:
        for rel, orig in saved.items():
            if orig is None:
                rn.drop(rel)
            else:
                rn.put(rel, orig)


def _find_kill(items: List[object], red: Callable[[List[object]], bool]) -> Optional[List[object]]:
    """items 全部で赤になるか、なるなら半分ずつに絞って落とす最小の組（組み合わせが要るならそこで止まる）"""
    if not items or not red(items):
        return None
    cur = items
    while len(cur) > 1:
        h = len(cur) // 2
        if red(cur[:h]):
            cur = cur[:h]
        elif red(cur[h:]):
            cur = cur[h:]
        else:
            break
    return cur


def data_gate(runner: Runner, script_rel: str, strings: Sequence[str], regexes: Sequence[Json], targets: Mapping[str, object]) -> Tuple[bool, str, Json]:
    """データを見る新しい verify の関門。固定の表の種類（json・css・docs の名前・根の名前）ごとに、verify の文字列・正規表現から取った禁じる形の候補を
    まとめて1回注入し、赤になれば半分ずつに絞って落とした語を record に残す。落ちたものがどれか1つ以上あり、かつ対照（どの文字列にも当たらない
    probe-benign-<hash> を同じ場所に注入）が全部緑のままであることを求める（P0-2）。緑を保てなければ人へ。名前の検査は道具が決めた名前（zz-probe-<hash>・docs/Probe_X.MD）。
    (通ったか, 通らない理由, record)。呼ぶのは addition_gate（A）だけ"""
    path = runner.repo / script_rel
    h = hashlib.sha1(path.read_bytes()).hexdigest()[:8]
    benign = f"probe-benign-{h}"
    t0 = time.monotonic()
    rec: Json = {"targets": {k: v for k, v in targets.items() if k != "dirs"}, "killed": {}, "contrast": {}, "runs": 0}
    words = [w for w in strings if _word_ok(w)]
    hints: List[str] = []
    for r in regexes:
        for smp in _regex_samples(str(r["pattern"]), str(r["flags"])):
            if re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{2,}", smp) and smp not in hints:
                hints.append(smp)
            if _word_ok(smp) and smp not in words:
                words.append(smp)
        # 規則の例は CSS・値の候補にも使う（上で words に足した）
    hints = hints[:4]
    entries: List[Tuple[str, str]] = []  # (鍵, 語)
    for i, w in enumerate(words):
        entries.append((f"zz-probe-{h}-{i}", w))
        for k in hints:
            entries.append((f"zz-probe-{h}-{i}-{k}", w))
    entries = entries[:MAX_ENTRIES]

    def red_of(build: Callable[[List[object]], Optional[Dict[str, bytes]]]) -> Callable[[List[object]], bool]:
        def red(items: List[object]) -> bool:
            files = build(items)
            if files is None:
                return False  # 壊れた注入は数えない（P1-3）
            rec["runs"] = int(rec["runs"]) + 1  # type: ignore[call-overload]
            with _injected(runner, files):
                return not runner.passes(path)
        return red

    def run_one(kind: str, items: List[object], build: Callable[[List[object]], Optional[Dict[str, bytes]]],
                benign_files: Optional[Dict[str, bytes]], label: Callable[[List[object]], object]) -> Optional[str]:
        """kind を試す。戻りは通らない理由（無ければ None）。落とせなかった kind は rec に書くだけで理由にしない"""
        got = _find_kill(items, red_of(build))
        if got is None:
            rec["killed"][kind] = []  # type: ignore[index]
            return None
        rec["killed"][kind] = label(got)  # type: ignore[index]
        if benign_files is None:
            rec["contrast"][kind] = "対照を作れない"  # type: ignore[index]
            return f"{script_rel}: 注入の対照（{kind}）を作れず、規則への反応と何にでも反応するのを分けられない"
        rec["runs"] = int(rec["runs"]) + 1  # type: ignore[call-overload]
        with _injected(runner, benign_files):
            green = runner.passes(path)
        rec["contrast"][kind] = "green" if green else "red"  # type: ignore[index]
        if not green:
            return (f"{script_rel}: どの文字列にも当たらない無害な値（{benign}）を同じ場所（{kind}）に入れても落ちる"
                    "（hash・全文の照合・知らないファイルへの反応など、何にでも反応する疑い。人が見る）")
        return None

    def docs_benign() -> Optional[Dict[str, bytes]]:
        ds = targets.get("docs")
        return {f"{ds[0]}/{benign}.md": b"x\n"} if ds else None  # type: ignore[index]

    problems: List[str] = []
    skipped: List[str] = []
    jf = targets.get("json")
    if jf:
        orig = (runner.repo / str(jf)).read_text(encoding="utf-8")

        def b_json(items: List[object]) -> Optional[Dict[str, bytes]]:
            new, why = _insert_json(orig, items)  # type: ignore[arg-type]
            if new is None:
                skipped.append(f"json: {why}")
                return None
            return {str(jf): new.encode("utf-8")}
        bn, why = _insert_json(orig, [(k, benign) for k, _ in entries]) if entries else (None, "候補なし")
        if bn is None:
            skipped.append(f"json: {why}")
        else:
            p = run_one("json", list(entries), b_json, {str(jf): bn.encode("utf-8")}, lambda g: [{"key": k, "word": w} for k, w in g][:6])  # type: ignore[misc]
            if p:
                problems.append(p)
    # 鍵を名指しで読む verify は、知らない鍵を足しても落ちない。名指しした鍵の値を差し替え、対照は別の鍵の値を差し替える
    if jf and not rec["killed"].get("json"):  # type: ignore[union-attr]
        for f in sorted((runner.repo / "src/locales").rglob("*.json")):
            text = f.read_text(encoding="utf-8")
            try:
                leaves = _leaf_paths(json.loads(text))
            except ValueError:
                continue
            named = sorted({w for w in strings if w in leaves})
            if not named:
                continue
            rel = _rel(f, runner.repo)
            other = next((p for n, p in leaves.items() if n not in named), None)
            p = run_one("json-key", list(named), lambda items: {rel: _replaced_json(text, [leaves[str(n)] for n in items], benign)},
                        {rel: _replaced_json(text, [other], benign)} if other else None, lambda g: [{"file": rel, "key": n} for n in g][:6])
            if p:
                problems.append(p)
            if rec["killed"]["json-key"]:  # type: ignore[index]
                break
    cf = targets.get("css")
    if cf:
        orig_css = (runner.repo / str(cf)).read_text(encoding="utf-8")
        crules = [(w, r) for i, w in enumerate(words) if (r := _css_rule(i, h, w))]

        def b_css(items: List[object]) -> Optional[Dict[str, bytes]]:
            return {str(cf): (orig_css.rstrip("\n") + "\n" + "\n".join(r for _, r in items) + "\n").encode("utf-8")}  # type: ignore[misc]
        if crules:
            bn_css = {str(cf): (orig_css.rstrip("\n") + f"\n.zz-probe-{h}-b{{--p:{benign}}}\n").encode("utf-8")}
            p = run_one("css", list(crules), b_css, bn_css, lambda g: [w for w, _ in g][:6])  # type: ignore[misc]
            if p:
                problems.append(p)
    ds = targets.get("docs")
    if ds:
        p = run_one("docs", list(ds), lambda items: {f"{d}/{DOCS_BAD_NAME}": b"x\n" for d in items}, docs_benign(), lambda g: [f"{d}/{DOCS_BAD_NAME}" for d in g])  # type: ignore[misc]
        if p:
            problems.append(p)
    if targets.get("root"):
        p = run_one("root", [f"zz-probe-{h}"], lambda items: {str(items[0]): b"x\n"}, docs_benign(), lambda g: list(g))  # type: ignore[misc]
        if p:
            problems.append(p)
    rec["skipped"] = skipped
    rec["elapsed_sec"] = round(time.monotonic() - t0, 1)
    if problems:
        return False, problems[0], rec
    if not any(rec["killed"].values()):  # type: ignore[union-attr]
        return False, (f"{script_rel}: データの場所（{'・'.join(k for k in targets if k != 'dirs')}）に禁じる形の候補を入れても1つも落ちない"
                       "（常に緑・見ていないデータの疑い、または注入が妥当な形を作れなかった）"), rec
    return True, "", rec


def addition_gate(runner: Runner, script_rel: str, cfg: Json) -> Tuple[bool, str, Json]:
    """新しい verify（A だけ。M・D は mutation_gate のまま、ops 審査 P0-1）の「常に緑」の拒否。
    製品のコードを見る verify は _product_gate（製品のファイルごとの変異）、データ（locales の json・css・docs の名前・根の名前）を見る verify は data_gate（対照つきの注入）。
    両方を持つ verify は両方の関門を求める（P1-4）。データの場所を文字列から見つけられない（パスを動的に組む等）verify で製品も無ければ人へ"""
    repo = runner.repo
    path = repo / script_rel
    strings, regexes, err = extract_literals(repo, runner.nm, script_rel)
    targets = {} if err else data_targets(repo, strings)
    prods = product_files(repo, script_rel, [path.read_text(encoding="utf-8")])
    if prods or not targets:
        ok, why, rec = _product_gate(runner, script_rel, cfg)
        if not ok:
            if not prods:
                why += ("。データの場所も文字列から見つけられない（動的なパスは人が見る）" if not err else f"。{err}")
            return False, why, rec
        if not targets:
            return True, "", rec
    else:
        rec = {"script": script_rel, "products": []}
    ok, why, drec = data_gate(runner, script_rel, strings, regexes, targets)
    rec["data"] = drec
    return ok, why, rec


# 全体 ---------------------------------------------------------------------------

def resolve_nm(repo: Path, cfg: Json) -> Optional[Path]:
    for c in (repo / "node_modules", Path(os.path.expanduser(str(cfg.get("node_modules") or "")))):
        if str(c) and (c / "@babel" / "parser").is_dir():
            return c.resolve()
    return None


def _base_tree(repo: Path, base_ref: str) -> Callable[[Path], None]:
    """base_ref の実の木を dst に置く関数（Runner の populate）。repo の .git には書かない（一時の索引で read-tree → checkout-index）。
    置いた後、写しに git の索引を持たせる（git ls-files を使う旧の verify が base の木でも動くように。seed_git_index）"""
    def populate(dst: Path) -> None:
        idx = dst.parent / "base.index"
        env = {**os.environ, "GIT_INDEX_FILE": str(idx)}
        for args in (["read-tree", base_ref], ["checkout-index", "-a", f"--prefix={dst}/"]):
            r = subprocess.run(["git", *args], cwd=repo, env=env, capture_output=True)
            if r.returncode != 0:
                raise RuntimeError(f"git {args[0]} が失敗（{r.stderr.decode('utf-8', 'replace').strip()[:150]}）")
        rels = [x for x in subprocess.run(["git", "ls-files", "-z"], cwd=repo, env=env, capture_output=True, check=True).stdout.decode("utf-8").split("\0") if x]
        idx.unlink(missing_ok=True)
        seed_git_index(repo, dst, [x for x in rels if (dst / x).is_file() or (dst / x).is_symlink()])
    return populate


def evaluate(repo: Path, changes: Mapping[str, str], master_text: Callable[[str], Optional[str]], cfg: Optional[Json] = None,
             run: Run = default_run, base_ref: Optional[str] = None) -> Verdict:
    """verify-*.js・registry・verifyData/ に当たる差分を判定する。excused に入らなかったパスは human に理由が付く（呼び出し側は今までどおり人へ回す）。
    これ以外のパス（package.json・scripts/lib/・e2e/ 等）には何もしない。
    base_ref（master_text と同じ点＝merge-base の SHA）を渡すと、比べられない verify を base の実の木で確かめて Verdict.incomparable に分ける。渡さなければ今までどおり赤。
    verifyData/ の変更は、それを読む verify-*.js（逆に辿る）を全部 ② で回し（旧は master の verify＋本、新は PR の verify＋本）、全部通れば通す"""
    c: Json = {**DEFAULTS, **(cfg or {})}
    repo = Path(repo).resolve()  # sandbox のプロファイルは実パスで見る（macOS の /var は /private/var）
    verifies = {p: s for p, s in changes.items() if VERIFY_RE.fullmatch(p)}
    datas = {p: s for p, s in changes.items() if is_data_path(p)}
    reg = changes.get(REGISTRY)
    if not verifies and reg is None and not datas:
        return Verdict(frozenset(), [], {})
    excused: set = set()
    human: List[str] = []
    record: Json = {"added": [], "addition": [], "mutation": []}
    nm = resolve_nm(repo, c)
    if nm is None:
        why = "node_modules（@babel/parser）が作業場所にも config の node_modules にも無く、verify を回せない"
        return Verdict(frozenset(), [f"{p}: {why}" for p in [*verifies, *datas, *([REGISTRY] if reg else [])]], {"error": why})
    all_paths = [*verifies, *datas, *([REGISTRY] if reg else [])]
    lock = contextlib.ExitStack()  # 変異のロック（scripts/mut_lock.py。本数・負荷の線は config/load-guard.json、取れるまで待つ。試験 HQ_TEST=1 は迂回）
    try:
        lock.enter_context(ml.held("verify_guard の変異"))
    except (ml.Busy, ValueError) as e:
        return Verdict(frozenset(), [f"{p}: 変異のロックを取れない（{e}）" for p in all_paths], {"error": f"mut_lock: {str(e)[:200]}"})
    try:
        rn_ctx = Runner(repo, nm, c, run)
    except (RuntimeError, OSError, subprocess.SubprocessError) as e:
        lock.close()
        return Verdict(frozenset(), [f"{p}: verify を回す場所を作れない（{type(e).__name__}: {str(e)[:150]}）" for p in [*verifies, *datas, *([REGISTRY] if reg else [])]], {"error": str(e)[:200]})
    readers = data_readers(repo, changes, master_text) if datas else {}
    swap: Dict[str, Tuple[Optional[bytes], Optional[bytes]]] = {}
    for p in datas:
        o = master_text(p)
        swap[p] = (o.encode("utf-8") if o is not None else None, (repo / p).read_bytes() if (repo / p).is_file() else None)
    data_readers_all = {v for rs in readers.values() for v in rs}
    others_memo: List[Dict[str, Tuple[Optional[bytes], Optional[bytes]]]] = []

    def others() -> Tuple[Swap, Sequence[str]]:
        """PR が変えた守り以外のファイル（対象の本文）の (base の中身, PR の中身)。要るとき（old_red）に1回だけ読む。base を字で読めない物（バイナリ等）は戻さず record に残す"""
        if not others_memo:
            out: Dict[str, Tuple[Optional[bytes], Optional[bytes]]] = {}
            for q, qs in sorted(changes.items()):
                if is_verify_path(q) or qs not in ("A", "M", "D"):
                    continue
                f = repo / q
                try:
                    o = None if qs == "A" else master_text(q)
                except UnicodeDecodeError:
                    o = None
                if (qs != "A" and o is None) or f.is_symlink():  # symlink は中身でなく張り先なので戻さない
                    record.setdefault("unreverted", []).append(q)  # type: ignore[union-attr]
                    continue
                out[q] = (o.encode("utf-8") if o is not None else None, f.read_bytes() if f.is_file() else None)
            others_memo.append(out)
        return others_memo[0], [str(x) for x in record.get("unreverted") or []]  # type: ignore[union-attr]
    base_memo: List[Optional[Runner]] = []

    def base_runner() -> Optional[Runner]:
        """base の実の木の Runner。要るとき（比べられない型の確かめ）に1回だけ作り、終わりに lock と一緒に片付ける。作れなければ None（今どおり赤）"""
        if not base_memo:
            b: Optional[Runner] = None
            if base_ref and (repo / ".git").exists():
                try:
                    b = Runner(repo, nm, c, run, populate=_base_tree(repo, base_ref))
                    lock.callback(b.__exit__, None, None, None)
                except (RuntimeError, OSError, subprocess.SubprocessError) as e:
                    record["base_error"] = f"{type(e).__name__}: {str(e)[:150]}"
            base_memo.append(b)
        return base_memo[0]
    gated: Dict[str, bool] = {}  # verify ごとの ①・② の合否（verifyData/ の判定に使う）
    inc_lines: List[str] = []
    with lock, rn_ctx as rn:
        for p, st in sorted(verifies.items()):
            if st == "A":
                if master_text(p) is not None:
                    human.append(f"{p}: 追加のはずが origin/master に既にある")
                    continue
                probs = static_problems((repo / p).read_text(encoding="utf-8"))
                if probs:
                    human += [f"{p}: {x}" for x in probs]
                    record.setdefault("static", []).extend(f"{p}: {x}" for x in probs)  # HR44: 書き方の誤りは作り手へ返せる（弱める変更ではない）
                elif not rn.passes(rn.repo / p):
                    human.append(f"{p}: 新しい verify が通らない")
                elif (cf := clock_failed(rn, p)):
                    human.append(f"{p}: 時刻の区切りで落ちる（{'・'.join(CLOCK_LABELS[k] for k in cf)}で時計を進めて回すと落ちる。"
                                 "固定の時刻を渡す・区切りに依る確かめを後ろに置く。#3424・#3428）")
                else:
                    ok, why, rec = addition_gate(rn, p, c)
                    record["addition"].append(rec)  # type: ignore[union-attr]
                    gated[p] = ok
                    if ok:
                        excused.add(p)
                        record["added"].append(p)  # type: ignore[union-attr]
                    else:
                        human.append(why)
            elif st in ("M", "D"):
                old = master_text(p)
                if old is None:
                    human.append(f"{p}: origin/master に無い（今ある verify の変更として見られない）")
                    continue
                if st == "M" and p not in data_readers_all and same_ast(nm, old, (rn.repo / p).read_text(encoding="utf-8")):
                    excused.add(p)  # 注釈・案内の文だけの変更（HR34 #2511）。振る舞いが同じなので変異で比べるまでもない
                    record.setdefault("same_ast", []).append(p)  # type: ignore[union-attr]
                    continue
                if st == "M":
                    probs = static_added_problems(old, (rn.repo / p).read_text(encoding="utf-8"))
                    if probs:  # 変更の新しい本文にも ① と同じ語の確かめ（P1-4）。旧から増えた語・新しく出た src の読みだけ止める
                        human += [f"{p}: {x}" for x in probs]
                        record.setdefault("static", []).extend(f"{p}: {x}" for x in probs)
                        continue
                ok, why, rec = mutation_gate(rn, p, old, st == "M", c, swap, others, base_runner)
                record["mutation"].append(rec)  # type: ignore[union-attr]
                gated[p] = ok
                if ok:
                    excused.add(p)
                else:
                    human.append(why)
                    if rec.get("outcome") in WARN_OUTCOMES:
                        inc_lines.append(why)
            else:
                human.append(f"{p}: 変更の種類 {st} は見ない")
        if datas:
            data_gate_verdicts(rn, nm, c, datas, readers, swap, master_text, gated, excused, human, record, others, base_runner, inc_lines)
        if reg is not None:
            if reg != "M":
                human.append(f"{REGISTRY}: 追加・削除ではなく変更だけ見る（status {reg}）")
            else:
                added, removed, why = registry_diff(master_text(REGISTRY), (repo / REGISTRY).read_text(encoding="utf-8"))
                bad_removed = [r for r in removed if f"scripts/maintenance/{r}" not in excused or verifies.get(f"scripts/maintenance/{r}") != "D"]
                if why:
                    human += [f"{REGISTRY}: {x}" for x in why]
                elif bad_removed:
                    human.append(f"{REGISTRY}: 行の削除は変異検査を通した verify の削除だけ許す（{'・'.join(bad_removed[:5])}）")
                else:  # 行の追加・削除・説明の欄の書き換え（HR34）のどれか。動きの欄の変更は why で人へ出ている
                    excused.add(REGISTRY)
                    record["registry"] = {"added": added, "removed": removed, "desc_only": not added and not removed}
    inc_set = set(inc_lines)
    if inc_lines:
        record["incomparable"] = len(inc_lines)
    # 赤を先に並べる（呼び手は先頭の1件を例に出す。先頭が「比べられない」で後ろの赤が隠れないように。ops 審査 11/20 P1）
    return Verdict(frozenset(excused), [h for h in human if h not in inc_set] + [h for h in human if h in inc_set], record, [h for h in human if h in inc_set])


def data_gate_verdicts(rn: Runner, nm: Path, c: Json, datas: Mapping[str, str], readers: Mapping[str, List[str]], swap: Swap,
                       master_text: Callable[[str], Optional[str]], gated: Dict[str, bool], excused: set, human: List[str], record: Json,
                       others: Optional[Others] = None, base: Optional[BaseRunner] = None, inc_lines: Optional[List[str]] = None) -> None:
    """verifyData/ の変更の判定（excused・human・record を足す）。読む verify のうち PR が変えていない物もここで ② に掛ける（旧の本と新の本で比べる）。
    読む verify が無い（静的な相対 import で辿れない・.json を fs で読む等）・読む verify のどれかが通らない・静的な語が増えたものは人へ"""
    record["data"] = {"readers": {k: list(v) for k, v in readers.items()}}
    for v in sorted({v for rs in readers.values() for v in rs} - set(gated)):
        old = master_text(v)
        if old is None:  # 作業場所にあって master に無いのに変更に無い（name_status の外）。比べられない
            gated[v] = False
            human.append(f"{v}: verifyData/ を読むが origin/master に無く比べられない")
            continue
        ok, why, rec = mutation_gate(rn, v, old, (rn.repo / v).is_file(), c, swap, others, base)
        rec["via_data"] = True
        record["mutation"].append(rec)  # type: ignore[union-attr]
        gated[v] = ok
        if not ok:
            human.append(f"{why}（verifyData/ の変更で）")
            if rec.get("outcome") in WARN_OUTCOMES and inc_lines is not None:
                inc_lines.append(human[-1])
    for p, st in sorted(datas.items()):
        old, new = swap[p]
        if st not in ("A", "M", "D"):
            human.append(f"{p}: 変更の種類 {st} は見ない")
            continue
        if new is not None:
            probs = static_added_problems((old or b"").decode("utf-8", "replace"), new.decode("utf-8", "replace"))
            if probs:
                human += [f"{p}: {x}" for x in probs]
                continue
        rs = readers.get(p) or []
        if not rs:
            human.append(f"{p}: verifyData/ の変更を読む verify-*.js が静的な相対 import で辿れず、変異で比べられない")
            continue
        bad = [v for v in rs if not gated.get(v)]
        if bad:
            outs = {str(r.get("script")): r.get("outcome") for r in record["mutation"]}  # type: ignore[union-attr]
            if all(outs.get(v) in WARN_OUTCOMES for v in bad):  # 読む verify が全部「比べられない」なら本も同じ結果（本の側の静的な語の赤は上で先に出ている）
                human.append(f"{p}: {INCOMPARABLE_HEAD}この verifyData/ を読む verify {len(bad)}/{len(rs)} 本が変異で比べられない（{'・'.join(bad[:3])}）。機械では通さず、人が差分を見る")
                if inc_lines is not None:
                    inc_lines.append(human[-1])
            elif all(outs.get(v) == OUT_SPLIT for v in bad):
                human.append(f"{p}: 【分けよ】この verifyData/ の変更を前段の PR へ。弱めかは未判定（この赤は手で通さない。前段の変異検査で決まる）（読む verify {len(bad)}/{len(rs)} 本とも、本文と同じ PR で動かしたので比べられない。{'・'.join(bad[:3])}）")
            else:
                human.append(f"{p}: 読む verify {len(bad)}/{len(rs)} 本が変異検査を通らない（{'・'.join(bad[:3])}）")
            continue
        excused.add(p)


# git の読み（呼び出し側の便）-----------------------------------------------------

def name_status(repo: Path, base: str) -> Dict[str, str]:
    """base（例 origin/master）と HEAD の分かれ目（merge-base）から HEAD への差（commit 済みの作業場所を見る）。
    素の base..HEAD だと、古い master の上の枝の作り直しで master 側が後から足した・変えた verify を枝が戻した物に数える（11/10 BOA-1422）"""
    r = subprocess.run(["git", "diff", "--name-status", "--no-renames", f"{base}...HEAD"], cwd=repo, capture_output=True, text=True, check=True)
    out: Dict[str, str] = {}
    for line in r.stdout.splitlines():
        st, _, p = line.partition("\t")
        if st[:1] in "AMD" and p:
            out[p] = st[:1]
    return out


def git_show(repo: Path, ref: str) -> Callable[[str], Optional[str]]:
    def f(path: str) -> Optional[str]:
        r = subprocess.run(["git", "show", f"{ref}:{path}"], cwd=repo, capture_output=True, text=True)
        return r.stdout if r.returncode == 0 else None
    return f
