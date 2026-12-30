/**
 * verify-verify-pr-pglite.js の部品。verify ではない。仮のファイルの木と、差分の例ごとの期待（選ぶ物）を置く。
 * import の行と PGlite の名は組み立てて書く（字のまま書くと、この部品を読む試験が PGlite を使うと判定される）。
 */
export const ROOT = "/repo";

const PG = ["@electric-sql", "pglite"].join("/");
const imp = (spec) => `import x from "${spec}";\n`;
const M = "scripts/maintenance/";

export const TREE = {
  // 静的な import の先の部品が PGlite を使う
  [`${M}verify-pg.js`]: imp("../lib/db.js") + 'const sql = read("212_race_facts.sql");\nconst json = join(ROOT, "config", "limits.json");\nlog("tools/other.js は読まない");\n',
  "scripts/lib/db.js": imp(PG) + imp("../../src/pure/rate.js"),
  "src/pure/rate.js": "export default 1;\n",
  // 動的な import
  [`${M}verify-pg-dynamic.js`]: `const { PGlite } = await import("${PG}");\nrun("scripts/daily/job.js");\nrender("pages/Home.jsx");\n`,
  "scripts/daily/job.js": imp("./jobRows.js"),
  "scripts/daily/jobRows.js": "export default 1;\n",
  "src/pages/Home.jsx": imp("../pure/label.js"),
  "src/pure/label.js": "export default 1;\n",
  // ディレクトリを列挙する
  [`${M}verify-pg-dir.js`]: imp(PG) + 'const DIR = new URL("../../docs/db-migration/", import.meta.url);\nreaddirSync(DIR);\nreaddirSync(join(ROOT, "src", "locales"));\nconst tag = "racer";\n',
  // 消した import 先
  [`${M}verify-pg-gone.js`]: imp(PG) + imp("../lib/removed.js"),
  [`${M}verify-plain.js`]: imp("../../src/pure/rate.js"),
  [`${M}verify-listed.js`]: imp("../../src/pure/label.js"),
};

export const SCRIPTS = Object.keys(TREE).filter((f) => f.startsWith(`${M}verify-`)).map((f) => f.slice(M.length));
export const LISTED = ["verify-listed.js"];
export const FILES = Object.keys(TREE);

/** 何も関わらないときに回るのは PGlite でも一覧でもない物だけ */
export const ALWAYS = ["verify-plain.js"];

/** [例の名, 差分, ALWAYS の他に回る物] */
export const CASES = [
  ["空の差分", [], []],
  ["関わらない文書", ["docs/knowledge/note.md"], []],
  ["閉包の奥の部品", ["src/pure/rate.js"], ["verify-pg.js"]],
  ["verify 自身", [`${M}verify-pg-dir.js`], ["verify-pg-dir.js"]],
  ["字で渡す子プロセスの先の import", ["scripts/daily/jobRows.js"], ["verify-pg-dynamic.js"]],
  ["根からでないパスで描く部品の import", ["src/pure/label.js"], ["verify-listed.js", "verify-pg-dynamic.js"]],
  ["新しい移行の SQL はディレクトリを列挙する物", ["docs/db-migration/999_new.sql"], ["verify-pg-dir.js"]],
  ["名で読む SQL", ["docs/db-migration/212_race_facts.sql"], ["verify-pg-dir.js", "verify-pg.js"]],
  ["fs で読む JSON", ["config/limits.json"], ["verify-pg.js"]],
  ["消した import 先", ["scripts/lib/removed.js"], ["verify-pg-gone.js"]],
  ["次の段を足す \"src\" は src の列挙でない", ["src/styles/a.css"], []],
  ["列挙する段は親と続けて書けば数える", ["src/locales/ja.json"], ["verify-pg-dir.js"]],
  ["ディレクトリでない同じ字（racer）は数えない", ["src/components/racer/a.jsx"], []],
  ["コードの名が本文に出るだけでは回さない", ["tools/other.js"], []],
  ["依存の版", ["package-lock.json"], ["verify-listed.js", "verify-pg-dir.js", "verify-pg-dynamic.js", "verify-pg-gone.js", "verify-pg.js"]],
];

/** 実物の木で確かめる例 */
export const REAL = {
  pgScript: "verify-race-facts-migration.js",
  newSql: "docs/db-migration/999_new.sql",
  unrelated: "docs/knowledge/stat-findings.md",
};
