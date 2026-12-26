/**
 * 本番の読み取り専用ロール claude_ro（ADR-0096）で、supabase-js の読みの形（from().select().gte()…range()）をそのまま使うための
 * 小さい代わりの client。分析の道具の読みを、管理者の鍵でも env SUPABASE_RO_DB_URL でも同じ関数で通す。
 * 使える操作は下にある物だけ（書き込みは無い）。値は row_to_json で受けるので、日付・配列・数値の形は PostgREST と同じ。
 */
import pg from "pg";
import { checkRoUrl, connectWithRetry, RO_ROLE } from "./roQuery.js";

const NAME = /^[a-z_][a-z0-9_]*$/;
const ident = (name) => {
  if (!NAME.test(name)) throw new Error(`列・表の名前として受け付けない: ${name}`);
  return `"${name}"`;
};
const OPERATORS = { gte: ">=", lte: "<=", lt: "<", eq: "=" };

/** @param {(text: string, values?: unknown[]) => Promise<{ rows: any[] }>} query pg の Client か PGlite の query */
export function pgReadClient(query) {
  return {
    from(table) {
      const filters = [];
      const orders = [];
      let columns = [];
      let head = false;
      let page = null;
      const run = async () => {
        const values = filters.map((f) => f.value);
        const where = filters.map((f, i) => `${ident(f.column)} ${f.op} $${i + 1}`).join(" AND ");
        const base = `FROM public.${ident(table)}${where ? ` WHERE ${where}` : ""}`;
        if (head) {
          const { rows } = await query(`SELECT count(*)::int AS n ${base}`, values);
          return { data: null, count: rows[0].n, error: null };
        }
        const order = orders.length ? ` ORDER BY ${orders.map(ident).join(", ")}` : "";
        const limit = page ? ` LIMIT ${page.limit} OFFSET ${page.offset}` : "";
        const inner = `SELECT ${columns.map(ident).join(", ")} ${base}${order}${limit}`;
        const { rows } = await query(`SELECT row_to_json(t) AS r FROM (${inner}) t`, values);
        return { data: rows.map((x) => x.r), error: null };
      };
      const builder = {
        select(list, options) {
          columns = list.split(",").map((c) => c.trim());
          head = Boolean(options?.head);
          return builder;
        },
        order(column) {
          orders.push(column);
          return builder;
        },
        range(from, to) {
          page = { offset: Number(from), limit: Number(to) - Number(from) + 1 };
          return builder;
        },
        then(resolve, reject) {
          return run()
            .catch((e) => ({ data: null, count: null, error: { message: e.message } }))
            .then(resolve, reject);
        },
      };
      for (const [method, op] of Object.entries(OPERATORS)) {
        builder[method] = (column, value) => {
          filters.push({ column, op, value });
          return builder;
        };
      }
      return builder;
    },
  };
}

/**
 * READ ONLY のトランザクションを開き、ロールが claude_ro であることを確かめる。
 * REPEATABLE READ なので、件数の確かめとページ分けの読みは同じ時点の行を見る
 * @param {(text: string) => Promise<{ rows: any[] }>} query
 */
export async function beginReadOnly(query) {
  await query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await query("SET LOCAL statement_timeout = '300s'");
  const { rows } = await query("SELECT current_user AS role, current_setting('transaction_read_only') AS ro");
  const { role, ro } = rows[0];
  if (role !== RO_ROLE || ro !== "on") {
    throw new Error(`接続が ${RO_ROLE} の READ ONLY でない（ロール ${role}、read_only ${ro}）。読まない`);
  }
}

/**
 * @param {string} url SUPABASE_RO_DB_URL
 * @returns {Promise<{ client: ReturnType<typeof pgReadClient>, close: () => Promise<void> }>}
 */
export async function openRoReadClient(url) {
  const connectionString = checkRoUrl(url);
  const conn = await connectWithRetry(
    () => new pg.Client({ connectionString, ssl: { rejectUnauthorized: false }, application_name: "claude-ro-analysis" }),
    { onRetry: (m) => console.error(m) },
  );
  const query = (text, values) => conn.query(text, values);
  await beginReadOnly(query);
  return {
    client: pgReadClient(query),
    close: async () => {
      await conn.query("ROLLBACK");
      await conn.end();
    },
  };
}
