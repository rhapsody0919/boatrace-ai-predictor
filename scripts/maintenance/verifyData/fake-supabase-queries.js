// 取得の関数（src/services/*Queries*.js）を偽の Supabase で試すための道具（verify-exhibition-time-runs・verify-st-runs が使う）。DB 接続なし
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

// キャッシュ（core.js の withCache）は localStorage に書く。node には無いのでメモリの物を差す
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const fakeClient = {
  name: "fake-supabase",
  setup(b) {
    b.onResolve({ filter: /supabaseClient(\.js)?$/ }, () => ({ path: "sb", namespace: "fake" }));
    b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({
      loader: "js",
      contents: "export const supabase = { from: (t) => globalThis.__fakeSb(t) };",
    }));
  },
};

/** src からの相対の取得のファイルを束ねて読み込む（supabase は globalThis.__fakeSb に向く）。キャッシュの log は黙らせる */
export async function loadQueries(file) {
  const out = await bundle({
    entryPoints: [path.join(ROOT, file)],
    plugins: [fakeClient],
    bundle: true,
    packages: "external",
    platform: "node",
    format: "cjs",
    write: false,
    define: { "import.meta.env": "{}" },
  });
  const mod = { exports: {} };
  const log = console.log;
  console.log = () => {};
  new Function("require", "module", "exports", out.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
  return { ...mod.exports, quiet: () => (console.log = () => {}), restore: () => (console.log = log) };
}

/** 表ごとの行を持つ偽の DB。in() で絞り range() で切る（fetchAllByIn）、await で eq・gte・lt の結果（entriesError で reject） */
export function fakeDb(tables, { entriesError = null } = {}) {
  return (table) => {
    let rows = tables[table] ?? [];
    const q = {
      select: () => q,
      eq: (c, v) => ((rows = rows.filter((r) => r[c] === v)), q),
      gte: (c, v) => ((rows = rows.filter((r) => r[c] >= v)), q),
      lt: (c, v) => ((rows = rows.filter((r) => r[c] < v)), q),
      in: (c, vs) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
      order: () => q,
      range: (a, b) => Promise.resolve({ data: rows.slice(a, b + 1), error: null }),
      then: (ok, ng) =>
        // 本物の client は throwOnError で失敗を例外にする（ADR-0069）ので、偽物も reject にする
        (entriesError ? Promise.reject(new Error(entriesError)) : Promise.resolve({ data: rows, error: null })).then(ok, ng),
    };
    return q;
  };
}

/** n 日前の日付（YYYY-MM-DD） */
export const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
