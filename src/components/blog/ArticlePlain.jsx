/**
 * 描画の塊が取れない時の本文。取得済みの Markdown を素の文字で出し、題と本文を失わない（ADR-0123 の追記）。
 * 段落の分け方と目次は src/pure/articleHeadings.js の plainArticle。innerHTML は使わない
 */
import InlineFetchError from "../InlineFetchError";

// 圏外で読み直すとページごと失うので、つながっている時だけ
const reload = () => {
  if (navigator.onLine !== false) window.location.reload();
};

export default function ArticlePlain({ blocks, notice }) {
  return (
    <div data-article-plain>
      <InlineFetchError message={notice} onRetry={reload} />
      {blocks.map(({ tag: Tag, id, lines }, i) => (
        <Tag key={i} id={id} style={{ whiteSpace: "pre-wrap" }}>
          {lines.join("\n")}
        </Tag>
      ))}
    </div>
  );
}
