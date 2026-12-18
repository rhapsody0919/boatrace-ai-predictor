/**
 * 記事の分析の証拠（data/analysis/articles/<id>/query.sql・result.json）の関門（純粋関数）。
 * 契約: docs/operation/content-pr-contract.md の「分析の証拠」。設計: docs/design/article-ro/spec.md。
 * fs・git・時計に触れない。入力は差分と HEAD の中身だけ。
 */
import { isIso, sha256Hex } from "./contentPrGateCommon.js";

export const EVIDENCE_RE =
  /^data\/analysis\/articles\/([^/]+)\/(query\.sql|result\.json)$/;
export const EVIDENCE_ROLE = "article_ro";
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const decode = (v) =>
  typeof v === "string" ? v : new TextDecoder("utf-8").decode(v);

/**
 * @param {{status: string, path: string}[]} entries 差分（削除を除く）
 * @param {Record<string, Uint8Array|string>} head
 * @param {{id?: string}|undefined} manifest
 * @returns {string[]} errors
 */
export function evidenceErrors(entries, head, manifest) {
  const errors = [];
  const dirs = new Map();
  for (const e of entries) {
    const m = e.path.match(EVIDENCE_RE);
    if (!m) continue;
    if (!dirs.has(m[1])) dirs.set(m[1], new Set());
    dirs.get(m[1]).add(m[2]);
  }
  for (const [dir, files] of dirs) {
    const at = `data/analysis/articles/${dir}`;
    if (!ID_RE.test(dir)) errors.push(`[evidence] ${at} の記事 id の形が違う`);
    if (manifest?.id !== undefined && manifest.id !== dir)
      errors.push(
        `[evidence] ${at} が manifest.id（${manifest.id}）の記事のものでない`,
      );
    if (!files.has("query.sql") || !files.has("result.json")) {
      errors.push(
        `[evidence] ${at} は query.sql と result.json を一緒に変える`,
      );
      continue;
    }
    const sql = head[`${at}/query.sql`];
    const raw = head[`${at}/result.json`];
    if (sql === undefined || raw === undefined) {
      errors.push(`[evidence] ${at} の中身が HEAD に無い`);
      continue;
    }
    const sqlText = decode(sql);
    let r;
    try {
      r = JSON.parse(decode(raw));
    } catch (err) {
      errors.push(
        `[evidence] ${at}/result.json を JSON として読めない: ${err.message}`,
      );
      continue;
    }
    if (r === null || typeof r !== "object" || Array.isArray(r)) {
      errors.push(`[evidence] ${at}/result.json が JSON のオブジェクトでない`);
      continue;
    }
    if (r.sql_sha256 !== sha256Hex(sql))
      errors.push(
        `[evidence] ${at}/result.json の sql_sha256 が query.sql の sha256 と違う`,
      );
    if (r.role !== EVIDENCE_ROLE)
      errors.push(
        `[evidence] ${at}/result.json の role が ${EVIDENCE_ROLE} でない（${JSON.stringify(r.role)}）`,
      );
    if (!isIso(r.fetched_at))
      errors.push(
        `[evidence] ${at}/result.json の fetched_at が時刻の形でない`,
      );
    const w = r.window;
    if (
      !w ||
      !DATE_RE.test(w.from ?? "") ||
      !DATE_RE.test(w.to ?? "") ||
      w.from > w.to
    )
      errors.push(
        `[evidence] ${at}/result.json の window が { from, to }（YYYY-MM-DD、from<=to）でない`,
      );
    if (!Array.isArray(r.rows))
      errors.push(`[evidence] ${at}/result.json の rows が配列でない`);
    else if (r.row_count !== r.rows.length)
      errors.push(
        `[evidence] ${at}/result.json の row_count（${r.row_count}）が rows の件数（${r.rows.length}）と違う`,
      );
    if (r.truncated === true)
      errors.push(
        `[evidence] ${at}/result.json が行数の上限で切れている（truncated）。集計を SQL の中で行う`,
      );
    if (!/^\s*(select|with)\b/i.test(sqlText))
      errors.push(`[evidence] ${at}/query.sql が SELECT・WITH で始まらない`);
  }
  return errors;
}
