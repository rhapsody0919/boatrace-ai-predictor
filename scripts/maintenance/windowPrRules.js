/**
 * window-pr.js の部品: 窓口が PR を入れてよいかの判定（gh・git に触れない純粋な関数）。
 * 自動マージの条件（owner-session「自動マージ」、オーナー 2026-11-23 決定・11-30 に戻した）:
 *   1 check が全部 pass か skipping（guard-weakening も。赤は持ち主へ返す）
 *   2 オーナーに回す物（2026-12-16 に絞った）:
 *     - CODEOWNERS の場所（鍵・配備・依存・本番 DB・CODEOWNERS 自身）は、GitHub の ruleset が持ち主の
 *       Approve を要らせる。Approve が無ければ mergeState が BLOCKED、あれば CLEAN になるので、CLEAN なら入れる
 *     - .claude/・AGENTS.md は GitHub が止めないので、オーナーがこの窓口の会話で承認した物だけ入れる
 *     - 関所の本体・lint は CODEOWNERS から外し、窓口が入れて後で一覧を報告する
 *   3 画面が変わる PR は、本文かコメントに「ファン評価: N周、P0 0・P1 0」か「ファン評価: 対象なし」
 *   4 定時の配備の前後（凍結）はマージしない
 * 止め置き（オーナーが止めた PR）は理由つきで外す。
 */
import { checkE2eSelection } from "../lib/e2eSelectionGate.js";
import { classifyE2eScope } from "./e2e-scope.js";
import { judgeE2eScope } from "./guard-pr-merge.js";

const GUARD_CHECK = "guard-weakening";
/** guard-weakening の赤を通したときに land の出力へ出す1行 */
export const GUARD_BYPASS_NOTE = "guard-weakening の赤をオーナー承認で通した";
/** WINDOW_GUARD_PASS=1 で通したときの1行（オーナー 2026-12-18 が窓口の判断へ委任。docs/adr の窓口の判断の ADR） */
export const GUARD_PASS_NOTE =
  "guard-weakening の赤を窓口の判断で通した（オーナー 2026-12-18 の委任）";

// 窓口の判断で通してよい赤の型。判定器（guard_weakening/spec_guard.py・verify_guard.py）の ::error:: の文頭で照らす。
// ①試験名が消えた（他の spec へ移った物を含む）・④spec を消した・②expect が減った・verify の rule_change（決まりの変更: 人が見る）。
// ③skip・only の増加・許可リスト（ALLOW）・【分けよ】【弱め】【揺れる】【比べられない】・確かめの形の数の減り・判定器の例外は通さない
const GUARD_PASS_TYPES = [
  /^SPEC [^:\n]+: (試験名が消えた|spec を消した)（/,
  /^SPEC expect が減った（/,
  /^VERIFY [^:\n]+: 【決まりの変更: 人が見る】/,
];
const GUARD_PASS_DENY = /【分けよ】|【弱め|【揺れる|【比べられない|確かめの形の数が旧より弱い側/;

const JOB_EXIT_LINE = /^Process completed with exit code \d+\.$/;

/** check-run の annotations（{annotation_level, message}）から、failure の本文だけを取る（notice・warning は型の外の決まった文なので見ない） */
export function failureMessages(annotations) {
  return (annotations ?? [])
    .filter((a) => a.annotation_level === "failure")
    .map((a) => a.message);
}

/**
 * guard-weakening の赤の注記（::error:: の本文）が、窓口の判断で通してよい型だけか。
 * 注記が読めない（null・空）は通さない（止める側に倒す）。
 * @param {string[]|null|undefined} messages
 * @returns {{ok: boolean, reason?: string}}
 */
export function guardPassable(rawMessages) {
  // job の最後の行「Process completed with exit code N.」は判定器の型でなく、赤なら必ず付く。型の照らし合わせから外す
  const messages = Array.isArray(rawMessages)
    ? rawMessages.filter((m) => !JOB_EXIT_LINE.test(m))
    : null;
  if (!messages || messages.length === 0)
    return { ok: false, reason: "注記を読めない" };
  const out = messages.find(
    (m) => GUARD_PASS_DENY.test(m) || !GUARD_PASS_TYPES.some((r) => r.test(m)),
  );
  return out === undefined
    ? { ok: true }
    : { ok: false, reason: `許す型の外: ${out.slice(0, 80)}` };
}

/** 配備の凍結の窓（JST の時分、[始め, 終わり)）。定時 05:45・11:45・17:45（ADR-0106）の前後 */
export const FREEZE_WINDOWS = [
  [530, 610],
  [1130, 1210],
  [1730, 1810],
];

/** hhmm（例 1145）が凍結の窓の中か */
export function inFreeze(hhmm) {
  return FREEZE_WINDOWS.some(([from, to]) => hhmm >= from && hhmm < to);
}

/** CODEOWNERS の本文から、パスの型の一覧を出す（注釈・空行を除く） */
export function codeownerPatterns(text) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(/\s+/)[0].replace(/^\//, ""));
}

function globToRegExp(glob) {
  const body = glob
    .split("**")
    .map((part) =>
      part
        .split("*")
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join("[^/]*"),
    )
    .join(".*");
  return new RegExp(`^${body}$`);
}

/** パスが型に当たるか。末尾の / と /** は配下の全部、それ以外は glob で全体一致 */
export function matchesPattern(file, pattern) {
  if (pattern.endsWith("/**")) return file.startsWith(pattern.slice(0, -2));
  if (pattern.endsWith("/")) return file.startsWith(pattern);
  return globToRegExp(pattern).test(file);
}

/** オーナーが入れる場所（CODEOWNERS・.claude/・AGENTS.md）を触るファイル */
export function ownerFiles(files, patterns) {
  return files.filter(
    (f) =>
      f.startsWith(".claude/") ||
      f === "AGENTS.md" ||
      patterns.some((p) => matchesPattern(f, p)),
  );
}

const SCREEN =
  /^src\/(components|pages|hooks|styles|locales)\/|^src\/App|\.css$/;

/** 画面が変わるファイル（画面の層・訳・CSS） */
export function isScreenFile(file) {
  return SCREEN.test(file);
}

const FAN_OK = /ファン評価[:：] *([0-9]+ *周、?P0 0・P1 0|対象なし)/;

/** 本文・コメントのどれかに、通ったファン評価の行があるか */
export function hasFanEval(texts) {
  return texts.some((t) => FAN_OK.test(t ?? ""));
}

const SESSION_ID =
  "local_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
// 欄: 「持ち主: local_…」「持ち主のセッション: local_…」（全角コロン・太字・括弧書き可）
const OWNER_FIELD = new RegExp(
  `持ち主(?:のセッション)?[*\\s]*[:：][*\\s]*(${SESSION_ID})`,
  "i",
);

/** 本文から持ち主のセッション（local_<uuid>）を拾う。欄があれば欄の ID を優先し、無ければ本文の最初の ID。無ければ null */
export function ownerSession(body) {
  const text = body ?? "";
  const id =
    text.match(OWNER_FIELD)?.[1] ??
    text.match(new RegExp(SESSION_ID, "i"))?.[0] ??
    null;
  return id?.toLowerCase() ?? null;
}

/** 赤・衝突の行に添える持ち主の表示。欄があれば ID、欄外の ID なら注記つき、無ければ「持ち主の欄なし」 */
export function ownerNote(body) {
  const text = body ?? "";
  const id = ownerSession(text);
  if (!id) return "持ち主の欄なし";
  return OWNER_FIELD.test(text)
    ? `持ち主: ${id}`
    : `持ち主: ${id}（欄外の ID）`;
}

/**
 * 1本の PR を振り分ける。
 * @param {{hold?: string|null, checks: {name: string, bucket: string}[], mergeState: string,
 *   files: string[], patterns: string[], texts: string[], ownerApproved?: boolean,
 *   guardPass?: boolean, guardErrors?: string[]|null}} pr
 * @returns {{verdict: string, detail?: string}}
 *   verdict は hold・pending・nochecks・red・conflict・notclean・owner・nofan・ok
 */
export function classify(pr) {
  if (pr.hold) return { verdict: "hold", detail: pr.hold };
  if (pr.checks.length === 0) return { verdict: "nochecks" };
  if (pr.checks.some((c) => c.bucket === "pending"))
    return { verdict: "pending" };
  const bad = pr.checks.filter((c) => !["pass", "skipping"].includes(c.bucket));
  // guard-weakening の赤だけは、オーナーがその PR の反転を会話で承認したとき（OWNER_APPROVED=1）に通す
  // （2026-12-17 オーナー決定 B。ruleset の必須から外した後の運用。docs/operation/guard-weakening-unrequire-owner-steps.md）。ほかの check の赤は今までどおり止める
  const guardOnly =
    bad.length > 0 && bad.every((c) => c.name === GUARD_CHECK);
  // WINDOW_GUARD_PASS=1（オーナー 2026-12-18 の委任）は guard-weakening の赤だけ、注記が許す型だけのときに通す。
  // ファン評価・.claude/ の承認・ほかの check の赤は飛ばさない。OWNER_APPROVED が先（今までの動きのまま）
  const byOwner = guardOnly && pr.ownerApproved === true;
  const passVerdict =
    guardOnly && !byOwner && pr.guardPass === true
      ? guardPassable(pr.guardErrors)
      : null;
  const guardBypassed = byOwner || passVerdict?.ok === true;
  if (bad.length > 0 && !guardBypassed)
    return {
      verdict: "red",
      detail: [
        bad.map((c) => c.name).join(","),
        passVerdict && `窓口の判断の外（${passVerdict.reason}）`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  return classifyMerge(pr, guardBypassed, byOwner ? GUARD_BYPASS_NOTE : GUARD_PASS_NOTE);
}

/** check が通った後の判定（衝突・守る場所・ファン評価）。guardBypassed は guard-weakening の赤をオーナー承認で通したか */
function classifyMerge(pr, guardBypassed, note) {
  if (pr.mergeState === "DIRTY") return { verdict: "conflict" };
  const owned = ownerFiles(pr.files, pr.patterns);
  const coded = owned.filter((f) =>
    pr.patterns.some((p) => matchesPattern(f, p)),
  );
  // CODEOWNERS の場所は、持ち主の Approve が無い間 GitHub が BLOCKED にする
  if (pr.mergeState === "BLOCKED" && coded.length > 0)
    return { verdict: "owner", detail: `GitHub の Approve 待ち: ${coded.join(" ")}` };
  // 必須から外した check の赤は mergeState を UNSTABLE にする。赤が guard-weakening だけなので、その分は許す
  if (pr.mergeState !== "CLEAN" && !(guardBypassed && pr.mergeState === "UNSTABLE"))
    return { verdict: "notclean", detail: pr.mergeState };
  // CLEAN なら CODEOWNERS の場所は Approve 済み。残りの .claude/・AGENTS.md は会話の承認が要る
  const charter = owned.filter((f) => !coded.includes(f));
  if (charter.length > 0 && !pr.ownerApproved)
    return { verdict: "owner", detail: charter.join(" ") };
  // ownerApproved: オーナーがこの窓口の会話でその PR のマージを直接承認した物（3 を飛ばす）
  if (!pr.ownerApproved && pr.files.some(isScreenFile) && !hasFanEval(pr.texts))
    return { verdict: "nofan" };
  return guardBypassed ? { verdict: "ok", detail: note } : { verdict: "ok" };
}

const MIGRATION_FILE = /^docs\/db-migration\/(\d{3}[a-z]?)_.+\.sql$/;

/**
 * マイグレーションの番号の衝突。master に無いファイル（＝その PR が足した物）の番号が、
 * master の番号か、ほかの開いた PR が足した番号と同じなら衝突（2026-12-14 に 235 が2回ぶつかった）。
 * @param {{number: number, files: string[]}[]} prs 開いた PR とその変更ファイル
 * @param {string[]} masterFiles origin/master の docs/db-migration/ のパス
 * @returns {Map<number, string[]>} PR の番号 -> 衝突の説明（衝突の無い PR は入れない）
 */
export function migrationClashes(prs, masterFiles) {
  const idOf = (f) => MIGRATION_FILE.exec(f)?.[1] ?? null;
  const onMaster = new Set(masterFiles);
  const masterIds = new Set(masterFiles.map(idOf).filter(Boolean));
  const added = prs.map((p) => ({
    number: p.number,
    ids: [
      ...new Set(
        p.files.filter((f) => !onMaster.has(f)).map(idOf).filter(Boolean),
      ),
    ],
  }));
  const out = new Map();
  for (const p of added) {
    const notes = [];
    for (const id of p.ids) {
      if (masterIds.has(id)) notes.push(`${id} は master に既にある`);
      const others = added.filter(
        (q) => q.number !== p.number && q.ids.includes(id),
      );
      if (others.length > 0)
        notes.push(`${id} は ${others.map((q) => `#${q.number}`).join("・")} と同じ`);
    }
    if (notes.length > 0) out.set(p.number, notes);
  }
  return out;
}

/**
 * land の E2E の範囲の確かめ。land はマージを子のプロセスで呼ぶので、手のマージの関所（guard-pr-merge.js）が掛からない。
 * 同じ判定をここで掛ける: origin/master の一覧（gateConfig）で差分を判定し直し、全部流すべき差分なら e2e-shard が全部成功し、
 * 成功した組が origin/master の e2e/shards.json の組の数そろうか（e2e-selected-scope 設計 2.2）。
 * 止めるなら理由の文、通すなら null。一覧を読めない・判定に失敗したら止める（関所は full に倒して組の数を飛ばすが、land は止めてよい）。
 * 一覧の変更が免除から外すだけか（関所の gateConfigRemovalOnly）は見ず、全部流すべき側で扱う（止める側）。
 * @param {{ pr: number, files: string[], checks: { name: string, state: string }[], gateConfig: unknown, io: object }} input
 * @returns {string | null}
 */
export function landE2eBlock({ pr, files, checks, gateConfig, io }) {
  const cannot = (why) =>
    `PR #${pr} の e2e の範囲を判定できません（${why}）。もう一度試してください。`;
  if (gateConfig == null) return cannot("origin/master の一覧を読めない");
  let scope;
  try {
    scope = classifyE2eScope(files, gateConfig).scope;
  } catch (error) {
    return cannot(error.message);
  }
  const scoped = judgeE2eScope(String(pr), scope, checks);
  if (scoped) return scoped.reason;
  if (scope !== "full") return null;
  return checkE2eSelection(String(pr), files, checks, io)?.reason ?? null;
}
