/**
 * 記事の目次（h2・h3 の段・字・id）を、本文の Markdown を描く途中の木から作る。DOM を読まないので、最初の描画（サーバーで描く HTML も）に目次が入る。
 * id は文書の順の連番。本文の見出しに付ける id と目次の id は、ここの同じ走査で作る（同じ題が重なっても別の id になる）。
 */
const LEVELS = { h2: 2, h3: 3 };
const tocHeadingId = (index) => `toc-heading-${index}`;

// DOM の textContent と同じ: 文字の節だけをつなぐ（注釈・画像の代替の字は入らない）
const textOf = (node) =>
  node.type === "text" ? node.value : (node.children ?? []).map(textOf).join("");

/**
 * rehype のプラグイン。h2・h3 に id を付け、見出しの列を onHeadings に渡す。
 * 許可リストで削る段（rehype-sanitize）より後に置く（前だと id が書き換わる）
 */
export function rehypeTocHeadings({ onHeadings } = {}) {
  return (tree) => {
    const headings = [];
    const visit = (node) => {
      const level = LEVELS[node.tagName];
      if (level) {
        const id = tocHeadingId(headings.length);
        node.properties = { ...node.properties, id };
        headings.push({ level, text: textOf(node), id });
      }
      (node.children ?? []).forEach(visit);
    };
    visit(tree);
    onHeadings?.(headings);
  };
}

const HEADING = /^(##|###) (.*)$/;
const CHART_LINE = /^\s*<ryujin-chart\b[^>]*>(\s*<\/ryujin-chart>)?\s*$/;

/**
 * 描画の塊が取れない時の本文（ArticlePlain）の段落と目次。見出し（##・###）と空行の段落だけ分け、図のタグの行は捨てる
 * @param {string} markdown 先頭の h1 を除いた本文
 */
export function plainArticle(markdown) {
  const blocks = [];
  const headings = [];
  let open = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(HEADING);
    if (heading) {
      const level = heading[1].length;
      const id = tocHeadingId(headings.length);
      headings.push({ level, text: heading[2], id });
      blocks.push({ tag: `h${level}`, id, lines: [heading[2]] });
      open = null;
    } else if (line.trim() === "") open = null;
    else if (!CHART_LINE.test(line)) {
      if (!open) blocks.push((open = { tag: "p", lines: [] }));
      open.lines.push(line);
    }
  }
  return { blocks, headings };
}
