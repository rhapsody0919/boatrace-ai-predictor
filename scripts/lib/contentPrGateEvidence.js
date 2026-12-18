/**
 * 記事の分析の証拠（data/analysis/articles/<id>/query.sql・result.json）の関門（純粋関数）。
 * 契約: docs/operation/content-pr-contract.md の「分析の証拠」。設計: docs/design/article-ro/spec.md。
 * fs・git・時計に触れない。入力は差分と HEAD の中身だけ。
 */
import { isIso, sha256Hex, toText } from "./contentPrGateCommon.js";

export const EVIDENCE_RE =
  /^data\/analysis\/articles\/([^/]+)\/(query\.sql|result\.json)$/;
export const EVIDENCE_ROLE = "article_ro";
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** result.json の中身の検査。それぞれ「違反の文」か null を返す */
const RESULT_RULES = [
  (r, sql) =>
    r.sql_sha256 === sha256Hex(sql)
      ? null
      : "sql_sha256 が query.sql の sha256 と違う",
  (r) =>
    r.role === EVIDENCE_ROLE
      ? null
      : `role が ${EVIDENCE_ROLE} でない（${JSON.stringify(r.role)}）`,
  (r) => (isIso(r.fetched_at) ? null : "fetched_at が時刻の形でない"),
  (r) =>
    DATE_RE.test(r.window?.from ?? "") &&
    DATE_RE.test(r.window?.to ?? "") &&
    r.window.from <= r.window.to
      ? null
      : "window が { from, to }（YYYY-MM-DD、from<=to）でない",
  (r) => (Array.isArray(r.rows) ? null : "rows が配列でない"),
  (r) =>
    !Array.isArray(r.rows) || r.row_count === r.rows.length
      ? null
      : `row_count（${r.row_count}）が rows の件数（${r.rows.length}）と違う`,
  (r) =>
    r.truncated === true
      ? "行数の上限で切れている（truncated）。集計を SQL の中で行う"
      : null,
];

function parseResult(raw, at) {
  try {
    const r = JSON.parse(toText(raw));
    if (r !== null && typeof r === "object" && !Array.isArray(r)) return { r };
    return {
      error: `[evidence] ${at}/result.json が JSON のオブジェクトでない`,
    };
  } catch (err) {
    return {
      error: `[evidence] ${at}/result.json を JSON として読めない: ${err.message}`,
    };
  }
}

function dirErrors(dir, files, head, manifest) {
  const at = `data/analysis/articles/${dir}`;
  const errors = [];
  if (!ID_RE.test(dir)) errors.push(`[evidence] ${at} の記事 id の形が違う`);
  if (manifest?.id !== undefined && manifest.id !== dir)
    errors.push(
      `[evidence] ${at} が manifest.id（${manifest.id}）の記事のものでない`,
    );
  if (!files.has("query.sql") || !files.has("result.json"))
    return [
      ...errors,
      `[evidence] ${at} は query.sql と result.json を一緒に変える`,
    ];
  const sql = head[`${at}/query.sql`];
  const raw = head[`${at}/result.json`];
  if (sql === undefined || raw === undefined)
    return [...errors, `[evidence] ${at} の中身が HEAD に無い`];
  const parsed = parseResult(raw, at);
  if (parsed.error) return [...errors, parsed.error];
  for (const rule of RESULT_RULES) {
    const msg = rule(parsed.r, sql);
    if (msg) errors.push(`[evidence] ${at}/result.json の${msg}`);
  }
  if (!/^\s*(select|with)\b/i.test(toText(sql)))
    errors.push(`[evidence] ${at}/query.sql が SELECT・WITH で始まらない`);
  return errors;
}

/**
 * @param {{status: string, path: string}[]} entries 差分（削除を除く）
 * @param {Record<string, Uint8Array|string>} head
 * @param {{id?: string}|undefined} manifest
 * @returns {string[]} errors
 */
export function evidenceErrors(entries, head, manifest) {
  const dirs = new Map();
  for (const e of entries) {
    const m = e.path.match(EVIDENCE_RE);
    if (m) dirs.set(m[1], (dirs.get(m[1]) ?? new Set()).add(m[2]));
  }
  return [...dirs].flatMap(([dir, files]) =>
    dirErrors(dir, files, head, manifest),
  );
}
