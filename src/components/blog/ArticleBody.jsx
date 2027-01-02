/**
 * 記事の本文の描画（react-markdown と remark・rehype の一式）。大きいので塊にし、BlogPost が本文と一緒に取る（ADR-0123 の追記）。
 * 取れない時は ArticlePlain が素の文字で出す。
 * 部品ではなく関数にして、描いた要素と同じ木から作った目次を一緒に返す（描くのは1回）
 */
import ReactMarkdown from "react-markdown";
import { blogRehypePlugins, blogRemarkPlugins } from "../../utils/blogMarkdownSanitize.js";
import { stripBlogLeadingH1 } from "../../utils/blogLeadingH1.js";
import { rehypeTocHeadings } from "../../pure/articleHeadings.js";
import BlogChart from "./BlogChart";

/** 段落の中身が図のタグ1つだけ（前後の空白を除く）か */
const isChartOnlyParagraph = (node) => {
  const kids = (node?.children ?? []).filter(
    (c) => !(c.type === "text" && c.value.trim() === ""),
  );
  return kids.length === 1 && kids[0].tagName === "ryujin-chart";
};

export default function renderArticleBody({ content, charts, chartLang, imageDimensions }) {
  let headings = [];
  // 部品（<ReactMarkdown>）でなく関数として呼ぶ。中で hook を使わない同期の関数で、呼んだ所で目次がそろう
  const element = ReactMarkdown({
    // gfm と、日本語の約物の隣の ** を太字にする cjk-friendly（blogMarkdownSanitize.js）
    remarkPlugins: blogRemarkPlugins,
    // 生の HTML を許可リストで削ってから描く（script・iframe・on*・javascript: を通さない）。目次の id はその後
    rehypePlugins: [
      ...blogRehypePlugins,
      [rehypeTocHeadings, { onHeadings: (found) => (headings = found) }],
    ],
    components: {
      // ブログの図（docs/design/blog-charts/contract.md）。1行のタグは段落に包まれるので、
      // タグだけの段落は p を外して図をそのまま置く（p の中に figure を入れない）
      "ryujin-chart": ({ src }) => (
        <BlogChart src={src} result={charts.get(src)} lang={chartLang} />
      ),
      p: ({ node, ...props }) =>
        isChartOnlyParagraph(node) ? props.children : <p {...props} />,
      // 表は横に流せる箱に入れ、375px で列を1〜2文字幅に潰さない
      table: ({ node, ...props }) => (
        <div className="blog-post-table-scroll"><table {...props} /></div>
      ),
      // Custom link renderer to open external links in new tab
      a: ({ node, ...props }) => {
        const isExternal = props.href?.startsWith("http");
        return (
          <a
            {...props}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
          />
        );
      },
      // 実寸法をwidth/height属性で渡し、ブラウザに事前スペースを確保させる
      // （CLS対策）。一律のaspect-ratio指定は使わない — 記事画像は比率が
      // 様々でトリミングにより画像が欠ける実害があったため撤回された経緯がある
      // （2026-09-07 PR#559）。実寸法ベースなら自然な比率のままCLSも防げる
      img: ({ node, ...props }) => (
        <img
          {...props}
          loading="lazy"
          decoding="async"
          width={imageDimensions[props.src]?.width}
          height={imageDimensions[props.src]?.height}
        />
      ),
    },
    children: stripBlogLeadingH1(content),
  });
  return { element, headings };
}
