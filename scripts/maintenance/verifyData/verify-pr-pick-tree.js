/**
 * verify-verify-pr-pick.js の部品。verify ではない。仮のファイルの木（実在のファイルを読まない）と差分の例のパスを置く。
 * パスの字を verify の本文に置くと、guard-weakening の関門がそれを「見ているデータの場所」と読むため、ここへ分けた。
 */
export const ROOT = "/repo";

// 仮の木の import は組み立てて書く（字のまま書くと、この部品の相対 import と読まれる）
const imp = (name, spec) => `import { ${name} } from "${spec}";\n`;

export const TREE = {
  "scripts/maintenance/verify-a.js":
    imp("f", "../lib/a.js") + 'const sql = new URL(`../../docs/db-migration/${"x"}`);\nconst name = "212_race_facts.sql";\n',
  "scripts/lib/a.js": imp("g", "./b.js") + "// 094_course_baselines.sql の注釈\nexport const f = g;\n",
  "scripts/lib/b.js": "export const g = 1;\n",
  "scripts/maintenance/verify-other.js": imp("h", "../lib/c.js"),
  "scripts/lib/c.js": "export const h = 2;\n",
};

export const SCRIPTS = ["verify-a.js", "verify-other.js", "verify-gone.js"];
export const DEEP_LIB = "scripts/lib/b.js";
export const VERIFY_OTHER = "scripts/maintenance/verify-other.js";
export const SQL_IN_VERIFY = "docs/db-migration/212_race_facts.sql";
export const SQL_IN_LIB_COMMENT = "docs/db-migration/094_course_baselines.sql";
export const UNRELATED = ["src/pure/zzz.js", "docs/x.md"];
