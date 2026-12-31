/**
 * 描画の塊が取れない時の本文。取得済みの Markdown を素の文字で出し、題と本文を失わない（ADR-0123 の追記）。
 * 見出し（##・###）と空行の段落だけ分け、図のタグの行は捨てる。innerHTML は使わない
 */
import InlineFetchError from "../InlineFetchError";
import { stripBlogLeadingH1 } from "../../utils/blogLeadingH1.js";

const HEADING = /^(##|###) (.*)$/;
const CHART_LINE = /^\s*<ryujin-chart\b[^>]*>(\s*<\/ryujin-chart>)?\s*$/;

const toBlocks = (markdown) => {
  const blocks = [];
  let open = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ tag: heading[1] === "##" ? "h2" : "h3", lines: [heading[2]] });
      open = null;
    } else if (line.trim() === "") open = null;
    else if (!CHART_LINE.test(line)) {
      if (!open) blocks.push((open = { tag: "p", lines: [] }));
      open.lines.push(line);
    }
  }
  return blocks;
};

// 圏外で読み直すとページごと失うので、つながっている時だけ
const reload = () => {
  if (navigator.onLine !== false) window.location.reload();
};

export default function ArticlePlain({ content, notice }) {
  return (
    <div data-article-plain>
      <InlineFetchError message={notice} onRetry={reload} />
      {toBlocks(stripBlogLeadingH1(content)).map(({ tag: Tag, lines }, i) => (
        <Tag key={i} style={{ whiteSpace: "pre-wrap" }}>
          {lines.join("\n")}
        </Tag>
      ))}
    </div>
  );
}
