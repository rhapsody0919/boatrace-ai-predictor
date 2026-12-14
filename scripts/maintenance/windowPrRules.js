/**
 * window-pr.js の部品: 窓口が PR を入れてよいかの判定（gh・git に触れない純粋な関数）。
 * 自動マージの条件（owner-session「自動マージ」、オーナー 2026-11-23 決定・11-30 に戻した）:
 *   1 check が全部 pass か skipping（guard-weakening も。赤は持ち主へ返す）
 *   2 CODEOWNERS の場所・.claude/・AGENTS.md を触る PR はオーナー
 *   3 画面が変わる PR は、本文かコメントに「ファン評価: N周、P0 0・P1 0」か「ファン評価: 対象なし」
 *   4 定時の配備の前後（凍結）はマージしない
 * 止め置き（オーナーが止めた PR）は理由つきで外す。
 */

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

/** 本文から持ち主のセッション（local_<uuid>）を拾う。無ければ null */
export function ownerSession(body) {
  return (body ?? "").match(/local_[0-9a-f-]{36}/)?.[0] ?? null;
}

/**
 * 1本の PR を振り分ける。
 * @param {{hold?: string|null, checks: {name: string, bucket: string}[], mergeState: string,
 *   files: string[], patterns: string[], texts: string[], ownerApproved?: boolean}} pr
 * @returns {{verdict: string, detail?: string}}
 *   verdict は hold・pending・nochecks・red・conflict・notclean・owner・nofan・ok
 */
export function classify(pr) {
  if (pr.hold) return { verdict: "hold", detail: pr.hold };
  if (pr.checks.length === 0) return { verdict: "nochecks" };
  if (pr.checks.some((c) => c.bucket === "pending"))
    return { verdict: "pending" };
  const bad = pr.checks.filter((c) => !["pass", "skipping"].includes(c.bucket));
  if (bad.length > 0)
    return { verdict: "red", detail: bad.map((c) => c.name).join(",") };
  if (pr.mergeState === "DIRTY") return { verdict: "conflict" };
  if (pr.mergeState !== "CLEAN")
    return { verdict: "notclean", detail: pr.mergeState };
  const owned = ownerFiles(pr.files, pr.patterns);
  if (owned.length > 0) return { verdict: "owner", detail: owned.join(" ") };
  // ownerApproved: オーナーがこの窓口の会話でその PR のマージを直接承認した物（3 を飛ばす）
  if (!pr.ownerApproved && pr.files.some(isScreenFile) && !hasFanEval(pr.texts))
    return { verdict: "nofan" };
  return { verdict: "ok" };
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
