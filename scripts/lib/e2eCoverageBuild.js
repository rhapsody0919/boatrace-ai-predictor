/**
 * 網羅のビルド（E2E_SOURCEMAP=1 の build:e2e）だけで、spec ごとに使った訳のキーと CSS のファイルを記録するための部品
 * （docs/design/e2e-selected-scope/design.md 8章、段 A2）。本番の build には入らない（vite.config.js が印で入れる）。
 *
 *   - 訳: src/i18n.js の最後に i18n.t を包む文を足す。使ったキーを sessionStorage に貯め、e2e/fixtures.js が test の終わりに読む
 *   - CSS: 各 CSS モジュールの頭に境の印 `/*! src:<path> *\/` を入れ、圧縮の後も残す（esbuild の legalComments: inline）。
 *     Playwright の CSS の網羅で使った範囲を取り、直前の印でファイルを決める
 */
import path from "node:path";

/** sessionStorage の置き場（window は遷移で作り直されるので、遷移をまたいで残る所に貯める） */
export const I18N_KEYS_STORAGE = "__e2eI18nKeys";

/** リポジトリの外（node_modules 等）の CSS の印。前の src のファイルの範囲をここで閉じる */
export const EXTERNAL_CSS = "-";

/** CSS モジュールの頭に入れる境の印（file はリポジトリからの相対、posix） */
export function cssBoundaryMarker(file) {
  return `/*! src:${file} */\n`;
}

/** vite の id（絶対パス・?query 付き）→ 印に入れる名前。リポジトリの外は EXTERNAL_CSS */
export function cssMarkerName(id, root) {
  const rel = path
    .relative(root, id.replace(/[?#].*$/, ""))
    .split(path.sep)
    .join("/");
  return rel.startsWith("..") || rel.split("/").includes("node_modules")
    ? EXTERNAL_CSS
    : rel;
}

/** src/i18n.js の最後に足す文。表示は変えない（元の t の戻り値をそのまま返す） */
export function i18nRecorderCode() {
  return `
;(() => {
  const KEY = ${JSON.stringify(I18N_KEYS_STORAGE)};
  let seen;
  try { seen = new Set(JSON.parse(sessionStorage.getItem(KEY) || "[]")); } catch { seen = new Set(); }
  const original = i18n.t.bind(i18n);
  i18n.t = (keys, ...rest) => {
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      if (typeof k !== "string" || seen.has(k)) continue;
      seen.add(k);
      // 記録できない所（opaque origin 等）でも画面を止めない。足りない分は表の組み立てで「常に流す」側に倒れる
      try { sessionStorage.setItem(KEY, JSON.stringify([...seen])); } catch { /* 記録だけを諦める */ }
    }
    return original(keys, ...rest);
  };
})();
`;
}

/**
 * 網羅のビルドだけの vite の plugin。訳の包みと CSS の境の印の2つと、印を圧縮の後に残す設定
 * @param {{ i18nFile?: string }} [options] i18nFile はリポジトリからの相対（既定 src/i18n.js）
 */
export function e2eCoverageBuildPlugins({ i18nFile = "src/i18n.js" } = {}) {
  let root = process.cwd();
  return [
    {
      name: "e2e-coverage-i18n-keys",
      configResolved(config) {
        root = config.root;
      },
      transform(code, id) {
        if (cssMarkerName(id, root) !== i18nFile) return undefined;
        return { code: code + i18nRecorderCode(), map: null };
      },
    },
    {
      name: "e2e-coverage-css-boundary",
      enforce: "pre",
      config: () => ({ esbuild: { legalComments: "inline" } }),
      transform(code, id) {
        if (!/\.css(?:$|\?)/.test(id) || /[?&](?:raw|url|inline)\b/.test(id))
          return undefined;
        return {
          code: cssBoundaryMarker(cssMarkerName(id, root)) + code,
          map: null,
        };
      },
    },
  ];
}

const MARKER = /\/\*!\s*src:(\S+)\s*\*\//g;

/**
 * 1つの stylesheet の CSS の網羅（page.coverage.stopCSSCoverage() の1要素）から、使った規則のある src の CSS を返す。
 * 印の直後から次の印までを1つのファイルとみる。最初の印より前・外の CSS（EXTERNAL_CSS）の範囲は数えない
 * @param {{ text?: string, ranges: { start: number, end: number }[] }} entry
 * @returns {Set<string>}
 */
export function cssFilesOfCoverage(entry) {
  const text = entry.text ?? "";
  const marks = [...text.matchAll(MARKER)].map((m) => ({
    file: m[1],
    start: m.index,
    body: m.index + m[0].length,
  }));
  const files = new Set();
  marks.forEach((mark, i) => {
    if (mark.file === EXTERNAL_CSS) return;
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length;
    if (entry.ranges.some((r) => r.start < end && r.end > mark.body))
      files.add(mark.file);
  });
  return files;
}
